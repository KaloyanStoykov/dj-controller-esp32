#include <Arduino.h>
#include "AudioOutputI2S.h"
#include <math.h>

// Your exact working pinout:
#define I2S_BCLK          25
#define I2S_LRCK          26
#define I2S_DOUT          22

#define SINE_SAMPLES      100
int16_t sineTable[SINE_SAMPLES * 2];

AudioOutputI2S *out = nullptr;

void setup() {
  Serial.begin(115200);
  delay(2000);
  Serial.println("\n\n=======================================");
  Serial.println("     ESP32 I2S AUDIO TEST STARTING     ");
  Serial.println("=======================================");
  Serial.printf("BCK: %d, LRCK: %d, DIN: %d\n", I2S_BCLK, I2S_LRCK, I2S_DOUT);

  out = new AudioOutputI2S();
  out->SetPinout(I2S_BCLK, I2S_LRCK, I2S_DOUT);
  out->SetGain(1.0);
  
  // Set format: 44.1kHz, 16-bit, Stereo
  out->SetRate(44100);
  out->SetBitsPerSample(16);
  out->SetChannels(2);
  
  out->begin();

  // Pre-calculate a 441 Hz sine wave
  const float amplitude = 4000.0; 
  for (int i = 0; i < SINE_SAMPLES; i++) {
    float angle = (2.0 * M_PI * i) / SINE_SAMPLES;
    int16_t sample = sin(angle) * amplitude;
    sineTable[i * 2] = sample;     // Left Channel
    sineTable[i * 2 + 1] = sample; // Right Channel
  }

  Serial.println("I2S Initialized. Playing pulsing beep...");
}

void loop() {
  static unsigned long lastToggle = 0;
  static bool isBeeping = false;

  // Toggle every 500ms
  if (millis() - lastToggle >= 500) {
    isBeeping = !isBeeping;
    lastToggle = millis();
  }

  if (isBeeping) {
    // Play the sine wave
    for (int i = 0; i < SINE_SAMPLES; i++) {
      int16_t sample[2] = { sineTable[i * 2], sineTable[i * 2 + 1] };
      while (!out->ConsumeSample(sample)) {
        delayMicroseconds(10);
      }
    }
  } else {
    // Play silence
    int16_t sample[2] = { 0, 0 };
    while (!out->ConsumeSample(sample)) {
      delayMicroseconds(10);
    }
  }
}