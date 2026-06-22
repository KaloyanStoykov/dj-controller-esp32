/*
  Split-screen TFT menu for ESP32 + ST7789 (240x320) + SD card
  -------------------------------------------------------
  GPIO  5  → TFT_CS
  GPIO  2  → TFT_DC
  GPIO  4  → TFT_RST
  GPIO 15  → BTN_CYCLE  (switches active panel)
  GPIO 32  → BTN_SWITCH (cycles message on active panel)
  GPIO 18  → CLK  (shared: TFT SCL + SD CLK)
  GPIO 23  → MOSI (shared: TFT SDA + SD MOSI)
  GPIO 19  → MISO (SD only)
  GPIO 13  → SD_CS

  Each panel is 240 × 160 px (half the 320-px height).
  The selected panel gets a coloured border + bright text.
*/

#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <SPI.h>
#include <SD.h>
#include "AudioFileSourceSD.h"
#include "AudioFileSourceBuffer.h"
#include "AudioGeneratorMP3.h"
#include "AudioGeneratorWAV.h"
#include "AudioOutputI2S.h"
#include "AudioOutputMixer.h"

// ── Pin definitions ───────────────────────────────────────────
#define TFT_CS   5
#define TFT_DC   2
#define TFT_RST  4
#define BTN_CYCLE  15
#define BTN_SWITCH 32
#define SD_CS    13

// ── Audio Configuration ───────────────────────────────────────
// Set to 1 to use external I2S DAC (e.g. PCM5102A or MAX98357A)
// Set to 0 to use internal ESP32 8-bit DAC on GPIO 25 (L) and 26 (R)
#define USE_EXTERNAL_I2S_DAC 1

#define I2S_BCLK 25
#define I2S_LRCK 26
#define I2S_DOUT 22

// ── Display size ──────────────────────────────────────────────
#define SCREEN_W  240
#define SCREEN_H  240
#define PANEL_H (SCREEN_H / 2)
#define PANEL_TOP_MARGIN 1  // prevents top border of panel 0 being clipped

// ── Colour palette (RGB565) ───────────────────────────────────
#define C_BLACK      0x0000
#define C_WHITE      0xFFFF
#define C_DARK_GREEN 0x0320   // panel A selected bg
#define C_DARK_BLUE  0x000D   // panel B selected bg
#define C_DIM        0x2104   // unselected bg (very dark grey)
#define C_GREEN      0x07E0   // panel A accent
#define C_BLUE       0x001F   // panel B accent (bright blue)
#define C_GREY       0x8410   // unselected text / border

// ── Panel text (set via serial CMD:SET_A / CMD:SET_B) ─────────
char panelTextA[64] = "Panel A";
char panelTextB[64] = "Panel B";

// ── Serial command buffer ─────────────────────────────────────
String serialBuffer = "";

// ── State ─────────────────────────────────────────────────────
uint8_t  activePanel  = 0;    // 0 = top (A), 1 = bottom (B)
// int matches the return type of digitalRead() — avoids bool truncation
int      lastCycle    = HIGH;
int      lastSwitch   = HIGH;
uint32_t lastDebounceCycle  = 0;
uint32_t lastDebounceSwitch = 0;
#define  DEBOUNCE_MS  200

Adafruit_ST7789 tft = Adafruit_ST7789(TFT_CS, TFT_DC, TFT_RST);

// ── Audio State ───────────────────────────────────────────────
AudioOutputI2S        *audioOut  = nullptr;
AudioOutputMixer      *mixer     = nullptr;
AudioOutputMixerStub  *stubA     = nullptr;
AudioOutputMixerStub  *stubB     = nullptr;

// ── ResampledAudioOutput Class for Pitch/Tempo Control ────────
class ResampledAudioOutput : public AudioOutput {
public:
  AudioOutput *target;
  float speed = 1.0f;
  
  // Resampling state
  int16_t prevSample[2] = {0, 0};
  int16_t currSample[2] = {0, 0};
  float phase = 0.0f;
  bool hasPending = false;

  ResampledAudioOutput(AudioOutput *target) : target(target), speed(1.0f), phase(0.0f), hasPending(false) {}

  virtual bool SetRate(int hz) override {
    return target->SetRate(hz);
  }
  virtual bool SetBitsPerSample(int bits) override {
    return target->SetBitsPerSample(bits);
  }
  virtual bool SetChannels(int channels) override {
    return target->SetChannels(channels);
  }
  virtual bool begin() override {
    phase = 0.0f;
    prevSample[0] = prevSample[1] = 0;
    currSample[0] = currSample[1] = 0;
    hasPending = false;
    return target->begin();
  }
  virtual bool stop() override {
    return target->stop();
  }

  virtual bool ConsumeSample(int16_t sample[2]) override {
    if (speed == 1.0f) {
      return target->ConsumeSample(sample);
    }

    if (!hasPending) {
      prevSample[0] = currSample[0];
      prevSample[1] = currSample[1];
      currSample[0] = sample[0];
      currSample[1] = sample[1];
      phase -= 1.0f;
      hasPending = true;
    }

    while (phase < 0.0f) {
      float frac = phase + 1.0f;
      int16_t outSample[2];
      outSample[0] = prevSample[0] + (int16_t)((currSample[0] - prevSample[0]) * frac);
      outSample[1] = prevSample[1] + (int16_t)((currSample[1] - prevSample[1]) * frac);
      
      if (!target->ConsumeSample(outSample)) {
        return false;
      }
      phase += speed;
    }

    hasPending = false;
    return true;
  }
};

ResampledAudioOutput  *resamplerA = nullptr;
ResampledAudioOutput  *resamplerB = nullptr;

// Deck A Resources
AudioFileSourceSD     *sourceA    = nullptr;
AudioFileSource       *fileA      = nullptr;
AudioGenerator        *decoderA   = nullptr;
volatile bool          isPlayingA = false;
volatile bool          isPausedA  = false;
int                    volumeA    = 100;
uint32_t               lastProgressSentA = 0;

// Deck B Resources
AudioFileSourceSD     *sourceB    = nullptr;
AudioFileSource       *fileB      = nullptr;
AudioGenerator        *decoderB   = nullptr;
volatile bool          isPlayingB = false;
volatile bool          isPausedB  = false;
int                    volumeB    = 100;
uint32_t               lastProgressSentB = 0;

int                    crossfaderVal = 50; // 0 (all A) to 100 (all B)

SemaphoreHandle_t spiMutex   = nullptr;
SemaphoreHandle_t audioMutex = nullptr;
TaskHandle_t      audioTaskHandle = nullptr;

// ── Audio Helper Functions ────────────────────────────────────
void updateGains() {
  float crossA = 1.0f - ((float)crossfaderVal / 100.0f);
  float crossB = (float)crossfaderVal / 100.0f;
  if (stubA) stubA->SetGain(crossA * ((float)volumeA / 100.0f));
  if (stubB) stubB->SetGain(crossB * ((float)volumeB / 100.0f));
}

void stopDeck(char deck) {
  if (deck == 'A') {
    isPlayingA = false;
    isPausedA = false;
    if (decoderA) {
      if (decoderA->isRunning()) decoderA->stop();
      delete decoderA;
      decoderA = nullptr;
    }
    if (fileA) {
      fileA->close();
      delete fileA;
      fileA = nullptr;
    }
    if (sourceA) {
      sourceA->close();
      delete sourceA;
      sourceA = nullptr;
    }
  } else {
    isPlayingB = false;
    isPausedB = false;
    if (decoderB) {
      if (decoderB->isRunning()) decoderB->stop();
      delete decoderB;
      decoderB = nullptr;
    }
    if (fileB) {
      fileB->close();
      delete fileB;
      fileB = nullptr;
    }
    if (sourceB) {
      sourceB->close();
      delete sourceB;
      sourceB = nullptr;
    }
  }
}

bool startDeck(char deck, const char* filepath) {
  if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
    if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
      stopDeck(deck);
      xSemaphoreGive(spiMutex);
    }

    Serial.printf("EVT:TRACK_PLAY:%c:%s\n", deck, filepath);

    AudioFileSourceSD *tempFile = nullptr;
    if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
      String path = filepath;
      if (!path.startsWith("/")) {
        path = "/" + path;
      }
      tempFile = new AudioFileSourceSD(path.c_str());
      if (!tempFile || !tempFile->isOpen()) {
        if (tempFile) delete tempFile;
        xSemaphoreGive(spiMutex);
        Serial.printf("EVT:PLAY_FAIL:%c:FILE_NOT_FOUND\n", deck);
        xSemaphoreGive(audioMutex);
        return false;
      }
      xSemaphoreGive(spiMutex);
    }

    ResampledAudioOutput *resampler = (deck == 'A') ? resamplerA : resamplerB;
    AudioGenerator *dec = nullptr;
    String pathStr = String(filepath);
    pathStr.toUpperCase();

    bool success = false;
    if (pathStr.endsWith(".MP3")) {
      dec = new AudioGeneratorMP3();
    } else if (pathStr.endsWith(".WAV")) {
      dec = new AudioGeneratorWAV();
    } else {
      Serial.printf("EVT:PLAY_FAIL:%c:UNSUPPORTED_FORMAT\n", deck);
      delete tempFile;
      xSemaphoreGive(audioMutex);
      return false;
    }

    // Allocate 32KB buffer in SRAM to prevent buffer starvation during concurrent reads
    AudioFileSourceBuffer *tempBuffer = nullptr;
    if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
      tempBuffer = new AudioFileSourceBuffer(tempFile, 32768);
      xSemaphoreGive(spiMutex);
    }

    if (!tempBuffer) {
      Serial.printf("EVT:PLAY_FAIL:%c:BUF_ALLOC\n", deck);
      delete dec;
      delete tempFile;
      xSemaphoreGive(audioMutex);
      return false;
    }

    if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
      resampler->speed = 1.0f; // Reset to normal speed on track load
      success = dec->begin(tempBuffer, resampler);
      xSemaphoreGive(spiMutex);
    }

    if (!success) {
      Serial.printf("EVT:PLAY_FAIL:%c:DEC_INIT\n", deck);
      delete dec;
      delete tempBuffer;
      delete tempFile;
      xSemaphoreGive(audioMutex);
      return false;
    }

    if (deck == 'A') {
      sourceA = tempFile;
      fileA = tempBuffer;
      decoderA = dec;
      isPlayingA = true;
      isPausedA = false;
    } else {
      sourceB = tempFile;
      fileB = tempBuffer;
      decoderB = dec;
      isPlayingB = true;
      isPausedB = false;
    }

    updateGains();
    xSemaphoreGive(audioMutex);
    return true;
  }
  return false;
}

// ── FreeRTOS Audio Task ───────────────────────────────────────
void audioTask(void *pvParameters) {
  while (true) {
    bool okA = true;
    bool okB = true;
    bool playing = false;

    if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
      playing = (isPlayingA && !isPausedA) || (isPlayingB && !isPausedB);
      if (isPlayingA && !isPausedA && decoderA && decoderA->isRunning()) {
        if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
          if (stubA) stubA->resetCount();
          okA = decoderA->loop();
          xSemaphoreGive(spiMutex);
        }
      }
      if (isPlayingB && !isPausedB && decoderB && decoderB->isRunning()) {
        if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
          if (stubB) stubB->resetCount();
          okB = decoderB->loop();
          xSemaphoreGive(spiMutex);
        }
      }
      
      // Loop the mixer to output mixed samples to I2S (uses I2S DMA, not SPI)
      mixer->loop();

      // Handle track end for Deck A
      if (isPlayingA && !okA) {
        if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
          stopDeck('A');
          xSemaphoreGive(spiMutex);
        }
        Serial.println("EVT:TRACK_END:A");
      }

      // Handle track end for Deck B
      if (isPlayingB && !okB) {
        if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
          stopDeck('B');
          xSemaphoreGive(spiMutex);
        }
        Serial.println("EVT:TRACK_END:B");
      }

      // Periodically (every 100ms) report progress for active decks
      uint32_t now = millis();
      if (isPlayingA && !isPausedA && fileA && (now - lastProgressSentA > 100)) {
        Serial.printf("EVT:PROGRESS:A:%lu:%lu\n", (unsigned long)fileA->getPos(), (unsigned long)fileA->getSize());
        lastProgressSentA = now;
      }
      if (isPlayingB && !isPausedB && fileB && (now - lastProgressSentB > 100)) {
        Serial.printf("EVT:PROGRESS:B:%lu:%lu\n", (unsigned long)fileB->getPos(), (unsigned long)fileB->getSize());
        lastProgressSentB = now;
      }

      xSemaphoreGive(audioMutex);
    }

    if (playing) {
      static uint32_t loopCount = 0;
      if (++loopCount % 5 == 0) {
        vTaskDelay(1);
      } else {
        vTaskDelay(0);
      }
    } else {
      vTaskDelay(10);
    }
  }
}

// ── Forward declarations ──────────────────────────────────────
void drawPanel(uint8_t panel, bool selected, const char* label,
               const char* msg, uint16_t accentColor, uint16_t bgColor);
void redrawAll();
void listDir(File dir, const String& prefix);

// ─────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  delay(500); // Allow power supply to stabilize (especially with external capacitor on SD card)

  // Initialize Mutexes
  spiMutex = xSemaphoreCreateMutex();
  audioMutex = xSemaphoreCreateMutex();

  // GPIO15: internal pull-up, button shorts to GND
  pinMode(BTN_CYCLE,  INPUT_PULLUP);
  // GPIO32: input-only pin, no internal pull-up available
  pinMode(BTN_SWITCH, INPUT_PULLUP);

  pinMode(TFT_CS, OUTPUT);
  digitalWrite(TFT_CS, HIGH);
  pinMode(SD_CS, OUTPUT);
  digitalWrite(SD_CS, HIGH);

  if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
    SPI.begin(18, 19, 23);
    bool sdMounted = false;
    for (int i = 0; i < 5; i++) {
      // Lowered from 12MHz to 8MHz to prevent signal degradation and read errors on shared SPI lines
      if (SD.begin(SD_CS, SPI, 8000000)) {
        sdMounted = true;
        break;
      }
      delay(200);
    }

    if (!sdMounted) {
      Serial.println("EVT:SD_FAIL");
      strcpy(panelTextA, "SD: FAIL");
    } else {
      Serial.println("EVT:SD_OK");
      strcpy(panelTextA, "SD: OK");
    }
    xSemaphoreGive(spiMutex);
  }

  // Initialize I2S Audio Output
  audioOut = new AudioOutputI2S();
#if USE_EXTERNAL_I2S_DAC
  audioOut->SetPinout(I2S_BCLK, I2S_LRCK, I2S_DOUT);
#else
  audioOut->SetOutputMode(DAC_BUILTIN);
#endif
  audioOut->SetGain(1.0f); // 100% default volume for testing

  // Initialize Software Mixer
  mixer = new AudioOutputMixer(4096, audioOut);
  stubA = mixer->NewInput();
  stubB = mixer->NewInput();
  resamplerA = new ResampledAudioOutput(stubA);
  resamplerB = new ResampledAudioOutput(stubB);
  updateGains();

  // Play a quick startup beep to verify the audio DAC works in the main app
  Serial.println("Playing startup beep...");
  audioOut->SetRate(44100);
  audioOut->SetBitsPerSample(16);
  audioOut->SetChannels(2);
  audioOut->begin();
  for (int i = 0; i < 44100 * 0.3; i++) { // 0.3 seconds beep
    float angle = (2.0 * M_PI * i * 440.0) / 44100.0;
    int16_t sampleVal = sin(angle) * 4000.0;
    int16_t sample[2] = { sampleVal, sampleVal };
    while (!audioOut->ConsumeSample(sample)) {
      delayMicroseconds(10);
    }
  }
  audioOut->stop();
  Serial.println("Startup beep finished.");

  Serial.println("Creating FreeRTOS Audio Task...");
  // Create FreeRTOS Audio Task on Core 0 with priority 5 to prevent starvation
  BaseType_t taskCreated = xTaskCreatePinnedToCore(
    audioTask,
    "AudioTask",
    8192,
    NULL,
    5,
    &audioTaskHandle,
    0
  );
  if (taskCreated != pdPASS) {
    Serial.println("CRITICAL: Failed to create AudioTask!");
  } else {
    Serial.println("AudioTask created successfully.");
  }

  Serial.println("Initializing TFT screen...");
  // Display
  if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
    tft.init(SCREEN_W, SCREEN_H);
    Serial.println("TFT screen initialized, setting rotation and filling screen...");
    tft.setRotation(2);   // 180 degree flip
    tft.fillScreen(C_BLACK);
    xSemaphoreGive(spiMutex);
  }
  Serial.println("TFT screen setup completed.");

  Serial.println("Calling initial redrawAll...");
  redrawAll();
  Serial.println("Setup function completed successfully.");
}

// ─────────────────────────────────────────────────────────────
void loop() {
  int cycleNow  = digitalRead(BTN_CYCLE);
  int switchNow = digitalRead(BTN_SWITCH);
  uint32_t now  = millis();

  // BTN_CYCLE (GPIO15): fires once per press, on release
  // Pattern: wait for HIGH->LOW (press), then LOW->HIGH (release),
  // then check debounce — prevents multi-fire from bounce or long holds
  if (cycleNow == HIGH && lastCycle == LOW) {
    if (now - lastDebounceCycle > DEBOUNCE_MS) {
      activePanel = 1 - activePanel;   // toggle 0 <-> 1
      redrawAll();
      lastDebounceCycle = now;
    }
  }

  // BTN_SWITCH: sends an event so the app can react
  if (switchNow == HIGH && lastSwitch == LOW) {
    if (now - lastDebounceSwitch > DEBOUNCE_MS) {
      Serial.println("EVT:BTN_SWITCH");
      lastDebounceSwitch = now;
    }
  }

  lastCycle  = cycleNow;
  lastSwitch = switchNow;

  // Serial command handling (non-blocking)
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      serialBuffer.trim();
      if (serialBuffer == "PING") {
        Serial.println("EVT:PONG");
      } else if (serialBuffer == "CMD:GET_DISPLAY") {
        Serial.printf("EVT:DISPLAY_A:%s\n", panelTextA);
        Serial.printf("EVT:DISPLAY_B:%s\n", panelTextB);
      } else if (serialBuffer.startsWith("CMD:SET_A:")) {
        serialBuffer.substring(10).toCharArray(panelTextA, sizeof(panelTextA));
        redrawAll();
        Serial.printf("EVT:DISPLAY_A:%s\n", panelTextA);
      } else if (serialBuffer.startsWith("CMD:SET_B:")) {
        serialBuffer.substring(10).toCharArray(panelTextB, sizeof(panelTextB));
        redrawAll();
        Serial.printf("EVT:DISPLAY_B:%s\n", panelTextB);
      } else if (serialBuffer == "CMD:LIST_FILES") {
        if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
          File root = SD.open("/");
          listDir(root, "");
          root.close();
          uint64_t freeBytes  = SD.totalBytes() - SD.usedBytes();
          uint64_t totalBytes = SD.totalBytes();
          Serial.printf("EVT:FILE_END:%llu:%llu\n", freeBytes, totalBytes);
          xSemaphoreGive(spiMutex);
        }
      } else if (serialBuffer.startsWith("CMD:PLAY:A:")) {
        String filepath = serialBuffer.substring(11);
        startDeck('A', filepath.c_str());
      } else if (serialBuffer.startsWith("CMD:PLAY:B:")) {
        String filepath = serialBuffer.substring(11);
        startDeck('B', filepath.c_str());
      } else if (serialBuffer.startsWith("CMD:PLAY:")) {
        // Fallback for single-deck commands
        String filepath = serialBuffer.substring(9);
        startDeck('A', filepath.c_str());
      } else if (serialBuffer == "CMD:PAUSE:A") {
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          isPausedA = true;
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:PAUSED:A");
      } else if (serialBuffer == "CMD:PAUSE:B") {
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          isPausedB = true;
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:PAUSED:B");
      } else if (serialBuffer == "CMD:PAUSE") {
        // Fallback
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          isPausedA = true;
          isPausedB = true;
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:PAUSED");
      } else if (serialBuffer == "CMD:RESUME:A") {
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          isPausedA = false;
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:RESUMED:A");
      } else if (serialBuffer == "CMD:RESUME:B") {
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          isPausedB = false;
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:RESUMED:B");
      } else if (serialBuffer == "CMD:RESUME") {
        // Fallback
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          isPausedA = false;
          isPausedB = false;
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:RESUMED");
      } else if (serialBuffer == "CMD:STOP:A") {
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
            stopDeck('A');
            xSemaphoreGive(spiMutex);
          }
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:STOPPED:A");
      } else if (serialBuffer == "CMD:STOP:B") {
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
            stopDeck('B');
            xSemaphoreGive(spiMutex);
          }
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:STOPPED:B");
      } else if (serialBuffer == "CMD:STOP") {
        // Fallback
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
            stopDeck('A');
            stopDeck('B');
            xSemaphoreGive(spiMutex);
          }
          xSemaphoreGive(audioMutex);
        }
        Serial.println("EVT:STOPPED");
      } else if (serialBuffer.startsWith("CMD:SET_VOL:A:")) {
        int vol = serialBuffer.substring(14).toInt();
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          volumeA = constrain(vol, 0, 100);
          updateGains();
          xSemaphoreGive(audioMutex);
        }
        Serial.printf("EVT:VOLUME:A:%d\n", volumeA);
      } else if (serialBuffer.startsWith("CMD:SET_VOL:B:")) {
        int vol = serialBuffer.substring(14).toInt();
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          volumeB = constrain(vol, 0, 100);
          updateGains();
          xSemaphoreGive(audioMutex);
        }
        Serial.printf("EVT:VOLUME:B:%d\n", volumeB);
      } else if (serialBuffer.startsWith("CMD:SET_VOL:")) {
        // Fallback for single-deck commands
        int vol = serialBuffer.substring(12).toInt();
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          volumeA = constrain(vol, 0, 100);
          volumeB = constrain(vol, 0, 100);
          updateGains();
          xSemaphoreGive(audioMutex);
        }
        Serial.printf("EVT:VOLUME:%d\n", vol);
      } else if (serialBuffer.startsWith("CMD:CROSSFADER:")) {
        int cross = serialBuffer.substring(15).toInt();
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          crossfaderVal = constrain(cross, 0, 100);
          updateGains();
          xSemaphoreGive(audioMutex);
        }
        Serial.printf("EVT:CROSSFADER:%d\n", crossfaderVal);
      } else if (serialBuffer.startsWith("CMD:SET_SPEED:A:")) {
        float spd = serialBuffer.substring(16).toFloat();
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          if (resamplerA) resamplerA->speed = constrain(spd, 0.5f, 2.0f);
          xSemaphoreGive(audioMutex);
        }
        Serial.printf("EVT:SPEED:A:%.4f\n", spd);
      } else if (serialBuffer.startsWith("CMD:SET_SPEED:B:")) {
        float spd = serialBuffer.substring(16).toFloat();
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) == pdTRUE) {
          if (resamplerB) resamplerB->speed = constrain(spd, 0.5f, 2.0f);
          xSemaphoreGive(audioMutex);
        }
        Serial.printf("EVT:SPEED:B:%.4f\n", spd);
      }
      serialBuffer = "";
    } else {
      serialBuffer += c;
    }
  }
}

// ── Draw both panels ──────────────────────────────────────────
void redrawAll() {
  if (xSemaphoreTake(spiMutex, portMAX_DELAY) == pdTRUE) {
    drawPanel(0, activePanel == 0, "PANEL A", panelTextA, C_GREEN, C_DARK_GREEN);
    drawPanel(1, activePanel == 1, "PANEL B", panelTextB, C_BLUE,  C_DARK_BLUE);
    xSemaphoreGive(spiMutex);
  }
}

// ── Draw a single panel ───────────────────────────────────────
void drawPanel(uint8_t panel, bool selected,
               const char* label, const char* msg,
               uint16_t accentColor, uint16_t bgColor) {

  int16_t  yOff   = panel * PANEL_H;
  uint16_t bg     = selected ? bgColor : C_DIM;
  uint16_t fg     = selected ? C_WHITE : C_GREY;
  uint16_t accent = selected ? accentColor : C_GREY;

  tft.fillRect(0, yOff, SCREEN_W, PANEL_H, bg);

  for (uint8_t t = 0; t < 2; t++) {
    tft.drawRect(t, yOff + t, SCREEN_W - (2 * t), PANEL_H - (2 * t), accent);
  }

  if (selected) {
    tft.fillTriangle(6, yOff + 16, 14, yOff + 11, 14, yOff + 21, accent);
  }

  tft.setTextColor(accent);
  tft.setTextSize(1);
  tft.setCursor(SCREEN_W / 2 - strlen(label) * 3, yOff + 12);
  tft.print(label);

  tft.drawFastHLine(8, yOff + 26, SCREEN_W - 16, accent);

  tft.setTextColor(fg);
  tft.setTextSize(2);
  int16_t  tx, ty;
  uint16_t tw, th;
  tft.getTextBounds(msg, 0, 0, &tx, &ty, &tw, &th);
  if (tw > SCREEN_W - 8) {
    tft.setTextSize(1);
    tft.getTextBounds(msg, 0, 0, &tx, &ty, &tw, &th);
  }
  int16_t msgX = max((int16_t)4, (int16_t)((SCREEN_W - tw) / 2));
  int16_t msgY = yOff + (PANEL_H / 2) - (th / 2) + 6;
  tft.setCursor(msgX, msgY);
  tft.print(msg);

  if (selected) {
    tft.setTextSize(1);
    tft.setTextColor(accent);
    tft.setCursor(8, yOff + PANEL_H - 14);
    tft.print("SELECTED");
  }
}

// ── Recursively list audio files on the SD card ───────────────
void listDir(File dir, const String& prefix) {
  while (true) {
    File entry = dir.openNextFile();
    if (!entry) break;

    String fullPath = prefix.length() ? prefix + "/" + entry.name() : entry.name();

    if (entry.isDirectory()) {
      listDir(entry, fullPath);
    } else {
      String upper = fullPath;
      upper.toUpperCase();
      if (upper.endsWith(".MP3") || upper.endsWith(".WAV")) {
        Serial.printf("EVT:FILE:%s:%lu\n", fullPath.c_str(), (unsigned long)entry.size());
      }
    }
    entry.close();
  }
}
