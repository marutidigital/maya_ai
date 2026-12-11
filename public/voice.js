const RECORD_SECONDS = 30;
const MAX_RECORD_BYTES = 2 * 1024 * 1024;
const formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];

export function createVoice({onState, onRecording, onError}) {
  let currentRecording, currentPlayback, context;
  let micGeneration = 0, recognition;

  function releaseRecording(cancel = true) {
    micGeneration++;
    const active = currentRecording;
    currentRecording = null;
    if (recognition) {
      const listener = recognition;
      recognition = null;
      listener.abort();
    }
    if (!active) return;
    clearTimeout(active.timer);
    if (cancel) active.recorder.onstop = null;
    if (active.recorder.state === 'recording') active.recorder.stop();
    for (const track of active.stream.getTracks()) track.stop();
  }

  function stopPlayback() {
    const active = currentPlayback;
    currentPlayback = null;
    if (active) {
      cancelAnimationFrame(active.frame);
      active.audio.pause();
      active.source?.disconnect();
      active.analyser?.disconnect();
      URL.revokeObjectURL(active.url);
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  function preparePlayback() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext && !context) context = new AudioContext();
      if (context?.state === 'suspended') context.resume().catch(() => {});
    } catch { /* Audio element playback is still available. */ }
  }

  async function play(blob) {
    stopPlayback();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    const active = {audio, url};
    currentPlayback = active;
    if (context?.state === 'running') {
      active.source = context.createMediaElementSource(audio);
      active.analyser = context.createAnalyser();
      active.analyser.fftSize = 512;
      active.source.connect(active.analyser);
      active.analyser.connect(context.destination);
    }

    const samples = new Float32Array(active.analyser?.fftSize || 0);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let level = 0;
    function measure() {
      if (currentPlayback !== active || audio.paused) return;
      active.analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample ** 2, 0) / samples.length);
      const next = Math.min(1, rms * 5);
      level += (next - level) * (next > level ? 0.45 : 0.15);
      onState('speaking', level);
      active.frame = requestAnimationFrame(measure);
    }
    audio.addEventListener('playing', () => {
      if (currentPlayback !== active) return;
      onState('speaking');
      if (active.analyser && !reducedMotion) {
        cancelAnimationFrame(active.frame);
        measure();
      }
    });
    audio.addEventListener('waiting', () => {
      if (currentPlayback === active) onState('loading');
    });
    audio.addEventListener('ended', () => {
      if (currentPlayback !== active) return;
      stopPlayback();
      onState('idle');
    }, {once: true});
    audio.addEventListener('error', () => {
      if (currentPlayback !== active) return;
      stopPlayback();
      onError('Audio could not be played.');
    }, {once: true});
    try {
      await audio.play();
    } catch {
      if (currentPlayback !== active) return;
      stopPlayback();
      throw new Error('Tap Listen to answer to play the audio.');
    }
  }

  async function record() {
    preparePlayback();
    stopPlayback();
    const mimeType = window.MediaRecorder && formats.find(format => MediaRecorder.isTypeSupported(format));
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Recording is unavailable here. Open MAYA in an updated browser over HTTPS or type your question.');
    }
    const generation = ++micGeneration;
    onState('permission');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (generation !== micGeneration) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      const recorder = new MediaRecorder(stream, {mimeType, audioBitsPerSecond: 64000});
      const active = {recorder, stream, chunks: [], bytes: 0, timer: null};
      currentRecording = active;
      recorder.ondataavailable = event => {
        if (event.data.size) {
          active.chunks.push(event.data);
          active.bytes += event.data.size;
          if (active.bytes > MAX_RECORD_BYTES && currentRecording === active) {
            releaseRecording();
            onError('Recording is too large. Try a shorter clip.');
          }
        }
      };
      recorder.onstop = () => {
        if (generation !== micGeneration) return;
        if (currentRecording === active) releaseRecording(false);
        const recording = new Blob(active.chunks, {type: active.chunks[0]?.type || mimeType});
        if (!recording.size) return onError('No audio captured. Try recording again.');
        onRecording(recording);
      };
      recorder.onerror = () => {
        if (currentRecording !== active) return;
        releaseRecording();
        onError('Recording failed. Check your microphone and try again.');
      };
      recorder.start(250);
      active.timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), RECORD_SECONDS * 1000);
      onState('listening');
    } catch {
      if (generation !== micGeneration) return;
      releaseRecording();
      for (const track of stream?.getTracks() || []) track.stop();
      throw new Error('Microphone access failed. Check your browser permissions or type your question.');
    }
  }

  function demoListen(onTranscript) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) throw new Error('Browser speech recognition is unavailable. You can type in the demo.');
    stopPlayback();
    const listener = new Recognition();
    recognition = listener;
    listener.lang = navigator.language || 'en-CA';
    listener.onresult = event => {
      if (listener === recognition) onTranscript(event.results[0][0].transcript);
    };
    listener.onerror = () => {
      if (listener !== recognition) return;
      recognition = null;
      onError('Microphone recognition failed. Use text to try the demo.');
    };
    listener.onend = () => {
      if (listener !== recognition) return;
      recognition = null;
      onState('idle');
    };
    listener.start();
    onState('listening');
  }

  return {
    record, play, preparePlayback, stopPlayback, demoListen,
    stopRecording() {
      const recorder = currentRecording?.recorder;
      if (recorder?.state === 'recording') recorder.stop();
      else if (recognition) recognition.stop();
    },
    cancel() {
      releaseRecording();
      stopPlayback();
      context?.close().catch(() => {});
      context = null;
    }
  };
}

export function encodeRecording(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',', 2)[1]);
    reader.onerror = () => reject(new Error('Could not read the recording.'));
    reader.readAsDataURL(blob);
  });
}
