/*
  Split-screen TFT menu for ESP32 + ST7789 (240x320)
  -------------------------------------------------------
  GPIO  5  → TFT_CS
  GPIO  2  → TFT_DC
  GPIO  4  → TFT_RST
  GPIO 15  → BTN_CYCLE  (switches active panel)
  GPIO 34  → BTN_SWITCH (cycles message on active panel)

  Each panel is 240 × 160 px (half the 320-px height).
  The selected panel gets a coloured border + bright text.
  GPIO 34 is input-only on ESP32 — no internal pull-up,
  so wire a 10 kΩ resistor from GPIO34 to 3.3 V.
*/

#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <SPI.h>

// ── Pin definitions ───────────────────────────────────────────
#define TFT_CS   5
#define TFT_DC   2
#define TFT_RST  4
#define BTN_CYCLE  15
#define BTN_SWITCH 32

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

// ── Messages for each panel ───────────────────────────────────
const char* messagesA[] = {
  "Hello World!",
  "Temp: 24.5 C",
  "Humidity: 61%",
  "All systems go"
};
const char* messagesB[] = {
  "Status: OK",
  "WiFi: connected",
  "Uptime: 0 days",
  "Press switch!"
};
const uint8_t MSG_COUNT = 4;   // same count for both panels

// ── Serial command buffer ─────────────────────────────────────
String serialBuffer = "";

// ── State ─────────────────────────────────────────────────────
uint8_t  activePanel  = 0;    // 0 = top (A), 1 = bottom (B)
uint8_t  msgIndexA    = 0;
uint8_t  msgIndexB    = 0;
// int matches the return type of digitalRead() — avoids bool truncation
int      lastCycle    = HIGH;
int      lastSwitch   = HIGH;
uint32_t lastDebounceCycle  = 0;  // separate timer per button
uint32_t lastDebounceSwitch = 0;
#define  DEBOUNCE_MS  200

Adafruit_ST7789 tft = Adafruit_ST7789(TFT_CS, TFT_DC, TFT_RST);

// ── Forward declarations ──────────────────────────────────────
void drawPanel(uint8_t panel, bool selected, const char* label,
               const char* msg, uint8_t msgIdx, uint8_t total,
               uint16_t accentColor, uint16_t bgColor);
void redrawAll();

// ─────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);

  // GPIO15: internal pull-up, button shorts to GND
  pinMode(BTN_CYCLE,  INPUT_PULLUP);
  // GPIO32: input-only pin, no internal pull-up available
  // Wire a 10k resistor from GPIO32 to 3.3V, button shorts to GND
  pinMode(BTN_SWITCH, INPUT_PULLUP);

  // Display
  tft.init(SCREEN_W, SCREEN_H);
  tft.setRotation(2);   // 180 degree flip
  tft.fillScreen(C_BLACK);

  redrawAll();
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

  // BTN_SWITCH (GPIO34): same release-based pattern
  if (switchNow == HIGH && lastSwitch == LOW) {
    if (now - lastDebounceSwitch > DEBOUNCE_MS) {
      if (activePanel == 0) {
        msgIndexA = (msgIndexA + 1) % MSG_COUNT;
      } else {
        msgIndexB = (msgIndexB + 1) % MSG_COUNT;
      }
      redrawAll();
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
      }
      serialBuffer = "";
    } else {
      serialBuffer += c;
    }
  }
}

// ── Draw both panels ──────────────────────────────────────────
void redrawAll() {
  drawPanel(
    /*panel*/  0,
    /*sel*/    activePanel == 0,
    /*label*/  "PANEL A",
    /*msg*/    messagesA[msgIndexA],
    /*idx*/    msgIndexA,
    /*total*/  MSG_COUNT,
    /*accent*/ C_GREEN,
    /*bg*/     C_DARK_GREEN
  );
  drawPanel(
    /*panel*/  1,
    /*sel*/    activePanel == 1,
    /*label*/  "PANEL B",
    /*msg*/    messagesB[msgIndexB],
    /*idx*/    msgIndexB,
    /*total*/  MSG_COUNT,
    /*accent*/ C_BLUE,
    /*bg*/     C_DARK_BLUE
  );
}

// ── Draw a single panel ───────────────────────────────────────
//  panel      : 0 = top half, 1 = bottom half
//  selected   : draws accent border + bright colours
//  label      : small header text ("PANEL A")
//  msg        : main message string
//  msgIdx     : 0-based index for the "n/total" counter
//  total      : number of messages in this panel's list
//  accentColor: RGB565 colour used when selected
//  bgColor    : RGB565 background when selected
void drawPanel(uint8_t panel, bool selected,
               const char* label, const char* msg,
               uint8_t msgIdx, uint8_t total,
               uint16_t accentColor, uint16_t bgColor) {

  // Calculate exact starting Y coordinate (Panel 0 = 0, Panel 1 = 160)
  int16_t  yOff    = panel * PANEL_H;  
  uint16_t bg      = selected ? bgColor : C_DIM;
  uint16_t fg      = selected ? C_WHITE : C_GREY;
  uint16_t accent  = selected ? accentColor : C_GREY;

  // Fill the exact half of the screen
  tft.fillRect(0, yOff, SCREEN_W, PANEL_H, bg);

  // Border (2 px thick, neatly contained inside the panel boundaries)
  for (uint8_t t = 0; t < 2; t++) {
    tft.drawRect(t, yOff + t, SCREEN_W - (2 * t), PANEL_H - (2 * t), accent);
  }

  // Selected indicator: small filled triangle on left edge
  if (selected) {
    tft.fillTriangle(6, yOff + 16, 14, yOff + 11, 14, yOff + 21, accent);
  }

  // Label (small, centred near top)
  tft.setTextColor(accent);
  tft.setTextSize(1);
  tft.setCursor(SCREEN_W / 2 - strlen(label) * 3, yOff + 12);
  tft.print(label);

  // Divider line under label
  tft.drawFastHLine(8, yOff + 26, SCREEN_W - 16, accent);

  // Main message (large, perfectly centred vertically inside its own 160px box)
  tft.setTextColor(fg);
  tft.setTextSize(2);
  int16_t  tx, ty;
  uint16_t tw, th;
  tft.getTextBounds(msg, 0, 0, &tx, &ty, &tw, &th);
  int16_t msgX = max((int16_t)4, (int16_t)((SCREEN_W - tw) / 2));
  int16_t msgY = yOff + (PANEL_H / 2) - (th / 2) + 6; // +6 shifts it down slightly to balance out the header space
  tft.setCursor(msgX, msgY);
  tft.print(msg);

  // Message index counter (bottom-right corner)
  char counter[8];
  snprintf(counter, sizeof(counter), "%u/%u", msgIdx + 1, total);
  tft.setTextSize(1);
  tft.setTextColor(accent);
  tft.setCursor(SCREEN_W - strlen(counter) * 6 - 8,
                yOff + PANEL_H - 14);
  tft.print(counter);

  // "SELECTED" badge (bottom-left, only when active)
  if (selected) {
    tft.setTextColor(accent);
    tft.setCursor(8, yOff + PANEL_H - 14);
    tft.print("SELECTED");
  }
}
