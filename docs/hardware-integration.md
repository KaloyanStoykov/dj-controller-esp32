# Unified ESP32 DJ Controller Hardware & Integration Manual

This document provides a comprehensive, step-by-step guide to assembling, configuring, and troubleshooting the ESP32 DJ Controller. It covers the **ST7789 TFT display**, **SPI SD Card Reader**, **PCM5102A I2S DAC**, and the **Electron desktop frontend interface**.

---

## 1. Master Pinout Mappings

The ESP32 shares its VSPI bus between the SD Card and the TFT Display, while utilizing a separate dedicated I2S bus for digital audio output.

| Component | Pin Label | ESP32 GPIO | Shared Bus / Function | Description |
|:---|:---|:---:|:---|:---|
| **ST7789 Screen** | VCC | **3.3V** | Power Rail | System 3.3V Power |
| | GND | **GND** | Ground Rail | Common Ground |
| | SCL | **18** | VSPI CLK (Shared) | SPI Clock |
| | SDA | **23** | VSPI MOSI (Shared) | SPI Master Out Slave In |
| | CS | **5** | TFT Chip-Select | Active LOW to select Screen |
| | DC | **2** | TFT Data/Command | Register select line |
| | RES | **4** | TFT Reset | Hardware reset line |
| **SD Card Reader**| 3V3 | **3.3V** | Power Rail | System 3.3V Power |
| | GND | **GND** | Ground Rail | Common Ground |
| | CLK | **18** | VSPI CLK (Shared) | SPI Clock |
| | MOSI | **23** | VSPI MOSI (Shared) | SPI Master Out Slave In |
| | MISO | **19** | VSPI MISO (Dedicated)| SPI Master In Slave Out (Dedicated to SD) |
| | CS | **13** | SD Chip-Select | Active LOW to select SD Card |
| **PCM5102A DAC**  | VIN | **5V** | Power Rail | **5V Recommended** (uses onboard LDO to filter noise) |
| | GND | **GND** | Ground Rail | Common Ground |
| | BCK | **25** | I2S Bit Clock (BCLK) | Audio sample clock |
| | LRCK | **26** | I2S Word Select (WS / LRCK)| Left/Right channel select |
| | DIN | **22** | I2S Data Out (DOUT) | Digital serial audio stream |
| | SCK | **GND** | System Clock (SCK) | **CRITICAL:** Ground to enable internal PLL |
| | XSMT | **3.3V** / **Open** | Soft Mute Control | Must be unmuted (see Section 3) |
| **Control Buttons**| BTN_CYCLE | **15** | Panel Cycle | Internal pullup (`INPUT_PULLUP`). Shorts to GND. |
| | BTN_SWITCH| **32** | Track Selection | **Requires external 10kΩ pullup** to 3.3V. |

---

## 2. Physical Wiring Schematics

### 2.1 Breadboard Pinout Overview
```text
                       ESP32 DEVKIT
                     ┌──────────────┐
                 3V3 │ [1]      [2] │ 5V  ────────────► PCM5102A VIN
                     │              │ GND ────────────► GND Rail
             TFT CS ◄─│ 5        21 │
             TFT DC ◄─│ 2        22 │────────────► PCM5102A DIN
            TFT RST ◄─│ 4        19 │────────────► SD MISO
          BTN_CYCLE ◄─│ 15       23 │────────────► TFT SDA & SD MOSI
                     │           18 │────────────► TFT SCL & SD CLK
                     │            5 │
                     │           13 │────────────► SD CS
                     │           25 │────────────► PCM5102A BCK
                     │           26 │────────────► PCM5102A LCK
         BTN_SWITCH ◄─│ 32       27 │
                     └──────────────┘
```

### 2.2 Shared SPI Bus Configuration
Because the ST7789 TFT display is write-only, it does not connect to the `MISO` line.
* **SCL (GPIO 18)** and **SDA (GPIO 23)** are wired in parallel to both the screen and the SD card reader.
* **MISO (GPIO 19)** is wired exclusively to the SD card.
* Chip-Select pins **TFT_CS (GPIO 5)** and **SD_CS (GPIO 13)** isolate the active component.

---

## 3. Critical Hardware Modifications (PCM5102A DAC)

Without these modifications, the DAC will output high-frequency noise, static buzzing, or will remain muted.

### 3.1 Grounding the `SCK` Pin (PLL Clock Generation)
The PCM5102A requires a high-frequency system clock (MCK). By hard-wiring the **`SCK`** pin to **GND**, you tell the board's internal PLL to generate its own system clock (MCK) from the I2S Bit Clock (`BCK`). If `SCK` is left floating, the DAC will not generate audio.

### 3.2 Unmuting the Board (`XSMT` Configuration)
The soft-mute pin (`XSMT`) is tied to Ground by default on the back of the PCB. You must disconnect it from Ground to unmute the DAC.

> [!WARNING]
> Do NOT connect the `XSMT` pin to 3.3V without cutting the default copper trace. Doing so creates a direct **3.3V-to-GND short circuit**, causing the ESP32 to brownout/bootloop.

#### Option A: Wire to 3.3V (Removable)
1. Flip the PCM5102A board over and find the three solder pads under the `XSMT` label (`H`, Center, `L`).
2. Notice the tiny copper trace connecting the Center pad to `L` (GND). Use a utility knife or box cutter to scrape and break this trace.
3. Connect a jumper wire from the header pin `XSMT` to the **3.3V rail** of your ESP32.

#### Option B: Bridge Pads (Wire-Free)
1. Cut the trace between Center and `L` as described in Option A.
2. Put a drop of solder to bridge the Center pad directly to **`H`** (High/3.3V).
3. The DAC is now permanently unmuted. You can leave the external `XSMT` header pin completely disconnected.

---

## 4. Software & Firmware Design

### 4.1 platformio.ini Settings
Add the following settings to your PlatformIO configuration. Ensure you are targeting the correct source files and libraries:
```ini
[env:mhetesp32devkit]
platform = espressif32
board = mhetesp32devkit
framework = arduino
upload_speed = 115200
monitor_speed = 115200
build_src_filter = +<*> -<audio_test.cpp>
lib_deps =
    adafruit/Adafruit ST7735 and ST7789 Library@^1.11.0
    adafruit/Adafruit GFX Library@^1.11.0
    earlephilhower/ESP8266Audio@^1.9.9
```

### 4.2 Shared SPI Bus Mutual Exclusion (FreeRTOS)
In the firmware, the UI runs on **Core 1** inside the Arduino `loop()` and `redrawAll()`, while the audio decoder task (`AudioTask`) runs on **Core 0**. Because both cores access the VSPI bus (SD card for files and TFT for screen drawing), a mutex is required to prevent bus collisions.

```cpp
// Mutex protection for SPI Bus
if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
    tft.fillRect(0, yOff, SCREEN_W, PANEL_H, bg);
    xSemaphoreGive(spiMutex);
}
```

### 4.3 I2S Audio Task and Priorities
To prevent audio decoding buffer underflows (stuttering) under CPU load:
* The **`AudioTask`** runs on **Core 0** with a high priority of **`5`**.
* The startup diagnostic tone is configured by explicitly setting the rate, bits, and channels before initializing the I2S peripheral:
```cpp
  audioOut->SetRate(44100);
  audioOut->SetBitsPerSample(16);
  audioOut->SetChannels(2);
  audioOut->begin();
```

---

## 5. Desktop Frontend Serial Communication (Electron)

### 5.1 The Line-Buffering Mechanism
Serial transmission splits data packets arbitrarily. Sending data from the ESP32 in a loop (e.g. during file listing or rapid status updates) can merge multiple events into a single serial block:
`"EVT:FILE:a.wav:100\nEVT:FILE:b.wav:200"`

In `dj-controller/src/main/serial.ts`, we handle this via line-buffering to prevent event corruption:
```typescript
function setupPortListeners(port: SerialPort): void {
  let rxBuffer = ''
  port.on('data', (chunk: Buffer) => {
    rxBuffer += chunk.toString()
    let boundary = rxBuffer.indexOf('\n')
    while (boundary !== -1) {
      const line = rxBuffer.slice(0, boundary).trim()
      rxBuffer = rxBuffer.slice(boundary + 1)
      if (line.startsWith('EVT:')) {
        const win = BrowserWindow.getAllWindows()[0]
        win?.webContents.send('serial:event', line.slice(4))
      }
      boundary = rxBuffer.indexOf('\n')
    }
  })
}
```

### 5.2 User Controls (SD Card Panel)
* **Hover Action:** Hovering over any track in the SD Card panel morphs its music icon into a **Play** icon.
* **Double-Click Action:** Double-clicking any track in the list loads and plays it immediately.

---

## 6. Troubleshooting FAQ

### 6.1 Playback is Silent (but UI says it is playing)
* **Verify Audio File Formats:** The `ESP8266Audio` library only plays standard 8-bit or 16-bit PCM WAV files, or MP3s. Ensure files are 44.1kHz stereo.
* **Check the Mute (`XSMT`) State:** Measure the voltage on the `XSMT` pin while playing. It must be solid 3.3V. If it reads 0V, the DAC is muted.
* **Validate SD Card Paths:** The firmware requires file paths to start with a leading slash (e.g., `/song.wav`). The code automatically formats incoming paths, but ensure the files are placed in the root or appropriate subdirectories on the SD card.
* **Verify Physical Connections:** If squeezing the module brings back the signal, resolder the DAC header pins.

### 6.2 Loud Static Buzzing or Noise
* **SCK Pin connection:** Verify that `SCK` is firmly grounded. If it is floating, you will hear a loud high-frequency static hum.
* **Move VIN from 3.3V to 5V:** The ESP32's 3.3V rail carries high-frequency digital noise from WiFi/SPI switching. Moving the DAC's `VIN` pin to the **5V pin** routes the power through the DAC's onboard low-noise LDO regulator, yielding a clean audio output.

### 6.3 ESP32 Bootloops / Crashes on Power-On
* **Disconnect `XSMT` wire immediately.** If the board boots normally after disconnecting it, you did not fully cut the trace between the Center pad and the `L` pad on the back of the DAC.
* **Watchdog Resets:** If the board reboots after printing `Startup beep finished.`, verify that the `AudioTask` stack size is at least 8192 bytes and that its loop yields using `vTaskDelay`.
