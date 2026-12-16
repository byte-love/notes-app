// Mono PCM16 little endian. Integrate the input over each 1/16000 s window,
// retaining fractional positions across render blocks (including 44.1 kHz).
class VoicePcm extends AudioWorkletProcessor {
    constructor() {
        super();
        this.buffer = new Int16Array(6400);
        this.size = this.phase = this.sum = 0;
        this.port.onmessage = e => {
            if (e.data !== 'flush') return;
            this.stopped = true;
            if (this.size) this.emit();
            this.port.postMessage('done');
        };
    }
    emit() {
        const samples = this.buffer.slice(0, this.size);
        this.port.postMessage(samples.buffer, [samples.buffer]);
        this.size = 0;
    }
    process(inputs) {
        if (this.stopped) return false;
        const channel = inputs[0]?.[0];
        if (!channel) return true;
        for (const sample of channel) {
            let left = 16000;
            while (left > 0) {
                const weight = Math.min(left, sampleRate - this.phase);
                this.sum += sample * weight;
                this.phase += weight;
                left -= weight;
                if (this.phase === sampleRate) {
                    this.buffer[this.size++] = Math.max(-32768, Math.min(32767, Math.round(this.sum / sampleRate * 32768)));
                    this.phase = this.sum = 0;
                    if (this.size === this.buffer.length) this.emit();
                }
            }
        }
        return true;
    }
}
registerProcessor('note-voice-pcm', VoicePcm);
