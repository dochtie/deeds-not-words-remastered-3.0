export interface TtsStatus {
  supported: boolean;
  speaking: boolean;
}

/**
 * Web Speech API Read-Aloud controller tailored for P7 classroom accessibility.
 * Safely feature-detects speechSynthesis on every call so missing or disabled
 * browser APIs degrade gracefully with zero uncaught errors.
 */
export class ReadAloudController {
  private speakingFlag = false;

  private getSynthesis(): SpeechSynthesis | null {
    if (typeof window === 'undefined') {
      return null;
    }
    try {
      const synth = (window as Window & { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
      if (
        !synth ||
        typeof synth.speak !== 'function' ||
        typeof synth.cancel !== 'function'
      ) {
        return null;
      }
      if (typeof SpeechSynthesisUtterance === 'undefined') {
        return null;
      }
      return synth;
    } catch {
      return null;
    }
  }

  private pickVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
    try {
      if (typeof synth.getVoices !== 'function') {
        return null;
      }
      const voices = synth.getVoices();
      if (!Array.isArray(voices) || voices.length === 0) {
        return null;
      }

      const british =
        voices.find((v) => /^en[-_]gb$/i.test(v.lang) && /scottish|uk|british|kate|daniel|serena|martha/i.test(v.name)) ??
        voices.find((v) => /^en[-_]gb$/i.test(v.lang)) ??
        voices.find((v) => v.lang.toLowerCase().startsWith('en-gb'));
      if (british) {
        return british;
      }

      const english = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      return english ?? null;
    } catch {
      return null;
    }
  }

  isSupported(): boolean {
    return this.getSynthesis() !== null;
  }

  getStatus(): TtsStatus {
    const synth = this.getSynthesis();
    if (!synth) {
      this.speakingFlag = false;
      return { supported: false, speaking: false };
    }
    let synthSpeaking = this.speakingFlag;
    try {
      if (typeof synth.speaking === 'boolean') {
        synthSpeaking = synth.speaking || this.speakingFlag;
      }
    } catch {
      // Ignore browser getter failures
    }
    return { supported: true, speaking: synthSpeaking };
  }

  speak(text: string): boolean {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (cleaned.length === 0) {
      return false;
    }

    const synth = this.getSynthesis();
    if (!synth) {
      this.speakingFlag = false;
      return false;
    }

    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = 'en-GB';
      utterance.rate = 0.95;
      utterance.pitch = 1.0;

      const preferredVoice = this.pickVoice(synth);
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }

      this.speakingFlag = true;
      utterance.onend = () => {
        this.speakingFlag = false;
      };
      utterance.onerror = () => {
        this.speakingFlag = false;
      };

      synth.speak(utterance);
      return true;
    } catch {
      this.speakingFlag = false;
      return false;
    }
  }

  stop(): void {
    this.speakingFlag = false;
    const synth = this.getSynthesis();
    if (!synth) {
      return;
    }
    try {
      synth.cancel();
    } catch {
      // Ignore cancellation errors on restricted environments
    }
  }
}
