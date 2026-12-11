/**
 * Audio Processing and Mastering.
 * Acquisizione, elaborazione, analisi, player, sequenza e waveform.
 */

// ELEMENTI DELLA PAGINA

const fileInput = document.getElementById("audio-file");
const sourceSelect = document.getElementById("original-source");
const originalAudio = document.getElementById("original-audio");
const playOriginalButton = document.getElementById("play-original");
const stopButton = document.getElementById("stop-audio");
const audioStatus = document.getElementById("audio-status");
const switchVersionButton = document.getElementById("switch-audio-version");
const comparisonStatus = document.getElementById("comparison-status");
const originalAnalysis = document.getElementById("original-analysis");
const waveform = document.getElementById("original-waveform");
const audioInfo = document.getElementById("original-info");

const recordButton = document.getElementById("record-audio");
const stopRecordingButton = document.getElementById("stop-recording");
const recordingStatus = document.getElementById("recording-status");

const processingSettings = document.getElementById("processing-settings");
const renderButton = document.getElementById("render-audio");
const processingStatus = document.getElementById("processing-status");
const processedResult = document.getElementById("processed-result");
const processedAudio = document.getElementById("processed-audio");
const processedWaveform = document.getElementById("processed-waveform");
const processedInfo = document.getElementById("processed-info");
const spectrumCanvas = document.getElementById("spectrum-comparison");
const downloadWav = document.getElementById("download-wav");

const sequenceInput = document.getElementById("sequence-files");
const sequenceSettings = document.getElementById("sequence-settings");
const sequenceList = document.getElementById("sequence-list");
const sequenceInfo = document.getElementById("sequence-info");
const sequenceStatus = document.getElementById("sequence-status");
const crossfadeSeconds = document.getElementById("crossfade-seconds");
const crossfadeCurve = document.getElementById("crossfade-curve");
const createSequenceButton = document.getElementById("create-sequence");

const originalEmpty = document.getElementById("original-empty");
const listenProcessedButton = document.getElementById("listen-processed");
const transportPlay = document.getElementById("transport-play");
const transportStop = document.getElementById("transport-stop");
const transportSeek = document.getElementById("transport-seek");
const transportCurrent = document.getElementById("transport-current");
const transportDuration = document.getElementById("transport-duration");
const transportName = document.getElementById("transport-name");
const transportVersion = document.getElementById("transport-version");
const transportVolume = document.getElementById("transport-volume");

// SORGENTI E STATO DELL’APPLICAZIONE

const mainPlayers = [originalAudio, processedAudio];
const transitionDurations = new Map();

const audioSources = {
  file: null,
  recording: null,
  sequence: null,
};

const numbers = new Intl.NumberFormat("it-IT", {
  maximumFractionDigits: 2,
});

const SPECTRUM_FFT_SIZE = 4096;

let originalUrl = null;
let originalBuffer = null;
let audioContext = null;
let recorder = null;

let processedUrl = null;
let processedBuffer = null;
let comparisonSpectrum = null;

let referencePlayer = originalAudio;

let sequenceTracks = [];
let nextSequenceTrackId = 1;

let recordingBusy = false;
let sequenceBusy = false;
let renderingBusy = false;

let originalSourceName = "";

function isAppBusy() {
  return recordingBusy || sequenceBusy || renderingBusy;
}

function pauseMainPlayers() {
  for (const player of mainPlayers) {
    player.pause();
  }
}

// CARICAMENTO AUDIO

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;

  recordingStatus.textContent = "";
  await useOriginalSource("file", file);
});

sourceSelect.addEventListener("change", async () => {
  const source = audioSources[sourceSelect.value];

  if (source) {
    await loadOriginalAudio(source);
  }
});

// REGISTRAZIONE MICROFONO

recordButton.addEventListener("click", async () => {
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder !== "function"
  ) {
    recordingStatus.textContent =
      "Microfono indisponibile. Apri la pagina su localhost o HTTPS.";
    return;
  }

  setRecordingBusy(true);
  recordingStatus.textContent = "In attesa del microfono…";

  let stream;

  try {
    audioContext ??= new AudioContext();

    stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
    });

    const activeRecorder = new MediaRecorder(stream);
    const chunks = [];
    let recordingFailed = false;

    activeRecorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    });

    activeRecorder.addEventListener("error", () => {
      recordingFailed = true;
    });

    activeRecorder.addEventListener("stop", async () => {
      stream.getTracks().forEach((track) => track.stop());

      recorder = null;
      stopRecordingButton.disabled = true;

      try {
        if (recordingFailed || chunks.length === 0) {
          recordingStatus.textContent =
            "Registrazione non riuscita. Riprova per qualche secondo.";
          return;
        }

        const recording = new Blob(chunks, {
          type: activeRecorder.mimeType || chunks[0].type,
        });

        recordingStatus.textContent = "";
        await useOriginalSource("recording", recording);
      } finally {
        setRecordingBusy(false);
      }
    });

    pauseMainPlayers();

    activeRecorder.start();
    recorder = activeRecorder;

    stopRecordingButton.disabled = false;
    recordingStatus.textContent = "Registrazione in corso…";
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());

    setRecordingBusy(false);

    recordingStatus.textContent =
      error.name === "NotAllowedError"
        ? "Consenti l’accesso al microfono nel browser e riprova."
        : "Impossibile avviare il microfono.";
  }
});

stopRecordingButton.addEventListener("click", () => {
  if (recorder?.state !== "recording") return;

  stopRecordingButton.disabled = true;
  recordingStatus.textContent = "Preparazione della registrazione…";

  recorder.stop();
});

// RIPRODUZIONE ORIGINALE

playOriginalButton.addEventListener("click", async () => {
  if (!originalAudio.paused && !originalAudio.ended) {
    originalAudio.pause();
    return;
  }

  try {
    await originalAudio.play();
    updatePlaybackControls();
  } catch (error) {
    if (error.name !== "AbortError") {
      audioStatus.textContent =
        `Riproduzione non riuscita (${error.name}).`;
    }
  }
});

stopButton.addEventListener("click", () => {
  originalAudio.pause();
  originalAudio.currentTime = 0;
});

for (const event of [
  "loadedmetadata",
  "play",
  "playing",
  "pause",
  "ended",
  "emptied",
]) {
  originalAudio.addEventListener(event, updatePlaybackControls);
}

originalAudio.addEventListener("error", () => {
  audioStatus.textContent = "Impossibile riprodurre questo audio.";
  updatePlaybackControls();
});

originalAudio.addEventListener("play", () => {
  processedAudio.pause();
});

processedAudio.addEventListener("play", () => {
  originalAudio.pause();
});

window.addEventListener("resize", () => {
  // Le waveform gestiscono il ridimensionamento con ResizeObserver.
  if (typeof ResizeObserver !== "function") {
    if (originalBuffer) {
      drawWaveform(waveform, originalBuffer);
    }

    if (processedBuffer) {
      drawWaveform(processedWaveform, processedBuffer);
    }
  }

  if (comparisonSpectrum) {
    drawSpectrum(spectrumCanvas, comparisonSpectrum);
  }
});

// VALORI DEI CONTROLLI

for (const output of document.querySelectorAll("output[for]")) {
  const input = document.getElementById(output.getAttribute("for"));

  const showValue = () => {
    output.textContent =
      numbers.format(Number(input.value)) + input.dataset.suffix;

    input.setAttribute("aria-valuetext", output.textContent);

    const progress =
      (Number(input.value) - Number(input.min)) /
      (Number(input.max) - Number(input.min));

    input.style.setProperty(
      "--range-progress",
      `${progress * 100}%`
    );
  };

  input.addEventListener("input", showValue);
  showValue();
}

for (const toggle of processingSettings.querySelectorAll(
  "[data-effect-toggle]"
)) {
  const effect = toggle.closest("fieldset");
  effect.disabled = !toggle.checked;

  toggle.addEventListener("change", () => {
    effect.disabled = !toggle.checked;
  });
}

processingSettings.addEventListener("input", () => {
  if (processedBuffer) {
    processingStatus.textContent =
      "Premi Elabora per applicare le nuove impostazioni.";
  }
});

// ELABORAZIONE ED ESPORTAZIONE

renderButton.addEventListener("click", async () => {
  if (!originalBuffer || isAppBusy()) {
    processingStatus.textContent =
      "Carica un audio e attendi la forma d’onda dell’originale.";
    return;
  }

  const input = originalBuffer;
  const inputUrl = originalUrl;
  const settings = readSettings();

  renderingBusy = true;
  syncBusyControls();

  processingStatus.textContent = "Elaborazione in corso…";

  try {
    const output = await renderOffline(input, settings);

    if (originalUrl !== inputUrl) return;

    if (settings.normalizeDb !== null) {
      normalizePeak(output, settings.normalizeDb);
    }

    if (settings.limiterDb !== null) {
      limitPeak(output, settings.limiterDb);
    }

    const { blob, peak, rms, clipped } = encodeWav(output);
    const commonLength = Math.min(input.length, output.length);

    const nextSpectrum = {
      sampleRate: input.sampleRate,
      original: measureSpectrum(input, commonLength),
      processed: measureSpectrum(
        output,
        commonLength,
        (sample) => quantizePcm16(sample) / 32768
      ),
    };

    const nextUrl = URL.createObjectURL(blob);

    resetProcessedAudio();

    processedBuffer = output;
    comparisonSpectrum = nextSpectrum;
    processedUrl = nextUrl;

    processedAudio.src = nextUrl;
    downloadWav.href = nextUrl;

    processedInfo.textContent =
      `Gain ${numbers.format(settings.gainDb)} dB · ` +
      `Durata ${numbers.format(output.duration)} s · ` +
      `Frequenza ${numbers.format(output.sampleRate)} Hz · ` +
      `Picco ${formatDbfs(peak)} dBFS · ` +
      `RMS ${formatDbfs(rms)} dBFS`;

    processedResult.hidden = false;

    drawWaveform(processedWaveform, output);
    drawSpectrum(spectrumCanvas, comparisonSpectrum);

    updateComparisonButton();

    if (clipped) {
      processingStatus.textContent =
        "Il WAV contiene clipping. Riduci il gain o attiva il limiter.";
    }
  } catch (error) {
    if (originalUrl === inputUrl) {
      processingStatus.textContent =
        "Impossibile elaborare questo audio.";

      console.error(error);
    }
  } finally {
    renderingBusy = false;
    syncBusyControls();
  }
});

function setRecordingBusy(busy) {
  recordingBusy = busy;
  syncBusyControls();
}

function syncBusyControls() {
  const busy = isAppBusy();

  recordButton.disabled = busy;
  fileInput.disabled = busy;

  sourceSelect.disabled =
    busy || !Object.values(audioSources).some(Boolean);

  renderButton.disabled = busy || !originalBuffer;
  processingSettings.disabled = renderingBusy;
  sequenceSettings.disabled = busy;

  createSequenceButton.disabled =
    busy || sequenceTracks.length < 2;

  updatePlaybackControls();
  updateComparisonButton();
}

function updatePlaybackControls() {
  const unavailable =
    isAppBusy() ||
    !originalUrl ||
    Boolean(originalAudio.error);

  playOriginalButton.disabled = unavailable;

  stopButton.disabled =
    unavailable ||
    originalAudio.readyState < HTMLMediaElement.HAVE_METADATA;

  playOriginalButton.textContent =
    originalAudio.paused || originalAudio.ended
      ? "Ascolta originale"
      : "Pausa originale";
}

async function useOriginalSource(kind, source) {
  audioSources[kind] = source;

  sourceSelect.querySelector(
    `option[value="${kind}"]`
  ).disabled = false;

  sourceSelect.value = kind;
  sourceSelect.disabled = isAppBusy();

  await loadOriginalAudio(source);
}

async function loadOriginalAudio(source) {
  const previousUrl = originalUrl;
  const currentUrl = URL.createObjectURL(source);

  originalUrl = currentUrl;

  originalSourceName =
    source.name ||
    (sourceSelect.value === "sequence"
      ? "Sequenza creata"
      : "Ultima registrazione");

  originalBuffer = null;
  resetProcessedAudio();

  originalAnalysis.hidden = true;
  originalEmpty.hidden = false;

  audioStatus.textContent = "Analisi audio in corso…";

  originalAudio.src = currentUrl;

  setComparisonReference(originalAudio);
  syncBusyControls();

  if (previousUrl) {
    URL.revokeObjectURL(previousUrl);
  }

  try {
    audioContext ??= new AudioContext();

    const bytes = await source.arrayBuffer();
    const buffer = await audioContext.decodeAudioData(bytes);

    if (originalUrl !== currentUrl) return;

    originalBuffer = buffer;

    audioInfo.textContent =
      `Durata ${numbers.format(buffer.duration)} s · ` +
      `Frequenza di elaborazione ${numbers.format(buffer.sampleRate)} Hz · ` +
      `Picco ${formatDbfs(measurePeak(buffer))} dBFS · ` +
      `RMS ${formatDbfs(measureRms(buffer))} dBFS`;

    originalAnalysis.hidden = false;
    originalEmpty.hidden = true;

    drawWaveform(waveform, buffer);

    if (!originalAudio.error) {
      audioStatus.textContent = "";
    }
  } catch {
    if (originalUrl === currentUrl && !originalAudio.error) {
      audioStatus.textContent =
        "Impossibile analizzare questo audio.";
    }
  } finally {
    if (originalUrl === currentUrl) {
      syncBusyControls();
    }
  }
}

function resetProcessedAudio() {
  processedBuffer = null;
  comparisonSpectrum = null;

  processedResult.hidden = true;
  processingStatus.textContent = "";

  if (!processedUrl) return;

  processedAudio.pause();
  processedAudio.removeAttribute("src");
  processedAudio.load();

  downloadWav.removeAttribute("href");

  URL.revokeObjectURL(processedUrl);
  processedUrl = null;

  setComparisonReference(originalAudio);
}

function readSettings() {
  const value = (id) =>
    Number(document.getElementById(id).value);

  const enabled = (id) =>
    document.getElementById(id).checked;

  return {
    gainDb: value("gain-db"),

    eq: enabled("eq-enabled")
      ? [
          {
            type: "lowshelf",
            frequency: 160,
            gainDb: value("eq-low"),
          },
          {
            type: "peaking",
            frequency: 1200,
            gainDb: value("eq-mid"),
          },
          {
            type: "highshelf",
            frequency: 5000,
            gainDb: value("eq-high"),
          },
        ]
      : null,

    compressor: enabled("compressor-enabled")
      ? {
          threshold: value("compressor-threshold"),
          ratio: value("compressor-ratio"),
        }
      : null,

    delay: enabled("delay-enabled")
      ? {
          seconds: value("delay-ms") / 1000,
          mix: value("delay-mix") / 100,
        }
      : null,

    normalizeDb: enabled("normalize-enabled")
      ? value("normalize-db")
      : null,

    limiterDb: enabled("limiter-enabled")
      ? value("limiter-db")
      : null,
  };
}

// RENDERING OFFLINE

async function renderOffline(input, settings) {
  const { numberOfChannels, length, sampleRate } = input;

  const delaySeconds =
    settings.delay?.mix > 0
      ? settings.delay.seconds
      : 0;

  const delayFrames = Math.ceil(delaySeconds * sampleRate);

  // Compensa il ritardo interno del compressore.
  const compressorFrames = settings.compressor
    ? Math.floor(0.006 * sampleRate)
    : 0;

  const outputFrames = length + delayFrames;

  const offline = new OfflineAudioContext(
    numberOfChannels,
    outputFrames + compressorFrames,
    sampleRate
  );

  const source = offline.createBufferSource();
  source.buffer = input;

  const gain = offline.createGain();
  gain.gain.value = dbToAmplitude(settings.gainDb);

  source.connect(gain);

  let lastNode = gain;

  if (settings.eq) {
    for (const band of settings.eq) {
      const filter = offline.createBiquadFilter();

      filter.type = band.type;

      filter.frequency.value = Math.min(
        band.frequency,
        sampleRate * 0.45
      );

      filter.gain.value = band.gainDb;

      lastNode.connect(filter);
      lastNode = filter;
    }
  }

  if (settings.compressor) {
    lastNode = addCompressor(
      offline,
      lastNode,
      settings.compressor,
      numberOfChannels
    );
  }

  if (delaySeconds > 0) {
    const direct = offline.createGain();
    const delayed = offline.createGain();
    const delay = offline.createDelay(1);

    direct.gain.value = 1 - settings.delay.mix;
    delayed.gain.value = settings.delay.mix;

    delay.delayTime.value = delaySeconds;

    lastNode.connect(direct);
    direct.connect(offline.destination);

    lastNode.connect(delay);
    delay.connect(delayed);
    delayed.connect(offline.destination);
  } else {
    lastNode.connect(offline.destination);
  }

  source.start(0);

  const rendered = await offline.startRendering();

  if (compressorFrames === 0) {
    return rendered;
  }

  const aligned = offline.createBuffer(
    numberOfChannels,
    outputFrames,
    sampleRate
  );

  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = rendered
      .getChannelData(channel)
      .subarray(compressorFrames);

    aligned.copyToChannel(samples, channel);
  }

  return aligned;
}

function addCompressor(context, input, settings, channels) {
  const createCompressor = () => {
    const node = context.createDynamicsCompressor();

    node.threshold.value = settings.threshold;
    node.ratio.value = settings.ratio;
    node.knee.value = 0;

    return node;
  };

  if (channels <= 2) {
    const compressor = createCompressor();

    input.connect(compressor);
    return compressor;
  }

  const splitter = context.createChannelSplitter(channels);
  const merger = context.createChannelMerger(channels);

  input.connect(splitter);

  for (let channel = 0; channel < channels; channel++) {
    const compressor = createCompressor();
    compressor.channelCount = 1;

    splitter.connect(compressor, channel, 0);
    compressor.connect(merger, 0, channel);
  }

  return merger;
}

// MISURE E PROCESSAMENTO DEI CAMPIONI

function dbToAmplitude(db) {
  return 10 ** (db / 20);
}

function formatDbfs(amplitude) {
  return amplitude === 0
    ? "−∞"
    : numbers.format(20 * Math.log10(amplitude));
}

function measurePeak(buffer) {
  let peak = 0;

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const sample of buffer.getChannelData(channel)) {
      peak = Math.max(peak, Math.abs(sample));
    }
  }

  return peak;
}

function measureRms(buffer) {
  let sumOfSquares = 0;

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const sample of buffer.getChannelData(channel)) {
      sumOfSquares += sample * sample;
    }
  }

  const sampleCount = buffer.length * buffer.numberOfChannels;

  return Math.sqrt(sumOfSquares / sampleCount);
}

function normalizePeak(buffer, targetDb) {
  const peak = measurePeak(buffer);
  if (peak === 0) return;

  const multiplier = dbToAmplitude(targetDb) / peak;

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);

    for (let frame = 0; frame < buffer.length; frame++) {
      samples[frame] *= multiplier;
    }
  }
}

function limitPeak(buffer, ceilingDb) {
  const ceiling =
    Math.floor(dbToAmplitude(ceilingDb) * 32768) / 32768;

  const release = Math.exp(-1 / (0.05 * buffer.sampleRate));

  const channels = Array.from(
    { length: buffer.numberOfChannels },
    (_, channel) => buffer.getChannelData(channel)
  );

  let gain = 1;

  for (let frame = 0; frame < buffer.length; frame++) {
    let peak = 0;

    for (const samples of channels) {
      peak = Math.max(peak, Math.abs(samples[frame]));
    }

    const maxGain = peak > ceiling ? ceiling / peak : 1;

    gain = Math.min(
      maxGain,
      1 - (1 - gain) * release
    );

    for (const samples of channels) {
      samples[frame] *= gain;
    }
  }
}

// DISEGNO DELLE WAVEFORM

function prepareCanvas(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  if (width === 0 || height === 0) {
    return null;
  }

  const scale = window.devicePixelRatio || 1;

  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const context = canvas.getContext("2d");
  context.scale(scale, scale);

  return {
    context,
    width,
    height,
    styles: getComputedStyle(canvas),
  };
}

function drawWaveform(canvas, buffer) {
  const layout = prepareCanvas(canvas);
  if (!layout) return;

  const { context, width, height, styles } = layout;

  const waveColor =
    styles.getPropertyValue("--wave-color").trim() ||
    "#65e59b";

  const gridColor =
    styles.getPropertyValue("--chart-grid").trim() ||
    "#30343d";

  const channelHeight = height / buffer.numberOfChannels;

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    const center = channelHeight * (channel + 0.5);
    const amplitude = channelHeight * 0.45;

    context.fillStyle = gridColor;
    context.fillRect(0, center, width, 1);

    context.fillStyle = waveColor;

    for (let x = 0; x < width; x++) {
      const start = Math.floor(
        x * samples.length / width
      );

      const end = Math.max(
        start + 1,
        Math.floor((x + 1) * samples.length / width)
      );

      let minimum = samples[start];
      let maximum = samples[start];

      for (let index = start + 1; index < end; index++) {
        minimum = Math.min(minimum, samples[index]);
        maximum = Math.max(maximum, samples[index]);
      }

      const top =
        center -
        Math.max(-1, Math.min(1, maximum)) * amplitude;

      const bottom =
        center -
        Math.max(-1, Math.min(1, minimum)) * amplitude;

      context.fillRect(
        x,
        top,
        1,
        Math.max(1, bottom - top)
      );
    }
  }
}

// ANALISI DELLO SPETTRO

function measureSpectrum(
  buffer,
  sampleCount,
  readSample = (sample) => sample
) {
  const size = SPECTRUM_FFT_SIZE;

  const windowLength = Math.min(size, sampleCount);
  const lastStart = sampleCount - windowLength;

  const windowCount = Math.min(
    24,
    1 + Math.ceil(lastStart / (size / 2))
  );

  const weights = new Float64Array(windowLength);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const power = new Float64Array(size / 2 + 1);

  let weightSum = 0;

  for (let index = 0; index < windowLength; index++) {
    const weight =
      windowLength === 1
        ? 1
        : 0.5 * (
            1 - Math.cos(
              2 * Math.PI * index / windowLength
            )
          );

    weights[index] = weight;
    weightSum += weight;
  }

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);

    for (let frame = 0; frame < windowCount; frame++) {
      const start =
        windowCount === 1
          ? 0
          : Math.round(
              frame * lastStart / (windowCount - 1)
            );

      real.fill(0);
      imaginary.fill(0);

      for (let index = 0; index < windowLength; index++) {
        real[index] =
          readSample(samples[start + index]) *
          weights[index];
      }

      fft(real, imaginary);

      for (let bin = 0; bin < power.length; bin++) {
        const oneSided =
          bin === 0 || bin === size / 2 ? 1 : 2;

        const amplitudeScale = oneSided / weightSum;

        power[bin] +=
          (real[bin] ** 2 + imaginary[bin] ** 2) *
          amplitudeScale ** 2;
      }
    }
  }

  const averages =
    windowCount * buffer.numberOfChannels;

  return power.map(
    (value) => 10 * Math.log10(value / averages)
  );
}

function fft(real, imaginary) {
  const size = real.length;

  for (
    let index = 1, reversed = 0;
    index < size;
    index++
  ) {
    let bit = size >> 1;

    while (reversed & bit) {
      reversed ^= bit;
      bit >>= 1;
    }

    reversed ^= bit;

    if (index < reversed) {
      [real[index], real[reversed]] =
        [real[reversed], real[index]];

      [imaginary[index], imaginary[reversed]] =
        [imaginary[reversed], imaginary[index]];
    }
  }

  for (let span = 2; span <= size; span *= 2) {
    const half = span / 2;
    const angle = -2 * Math.PI / span;

    const rotationReal = Math.cos(angle);
    const rotationImaginary = Math.sin(angle);

    for (let start = 0; start < size; start += span) {
      let factorReal = 1;
      let factorImaginary = 0;

      for (let offset = 0; offset < half; offset++) {
        const left = start + offset;
        const right = left + half;

        const sumReal =
          factorReal * real[right] -
          factorImaginary * imaginary[right];

        const sumImaginary =
          factorReal * imaginary[right] +
          factorImaginary * real[right];

        real[right] = real[left] - sumReal;

        imaginary[right] =
          imaginary[left] - sumImaginary;

        real[left] += sumReal;
        imaginary[left] += sumImaginary;

        const nextFactor =
          factorReal * rotationReal -
          factorImaginary * rotationImaginary;

        factorImaginary =
          factorReal * rotationImaginary +
          factorImaginary * rotationReal;

        factorReal = nextFactor;
      }
    }
  }
}

function drawSpectrum(
  canvas,
  { sampleRate, original, processed }
) {
  const layout = prepareCanvas(canvas);
  if (!layout) return;

  const { context, width, height, styles } = layout;

  const originalColor =
    styles.getPropertyValue("--original-color").trim() ||
    "#65e59b";

  const processedColor =
    styles.getPropertyValue("--processed-color").trim() ||
    "#ff8bad";

  const left = 46;
  const right = width - 15;
  const top = 22;
  const bottom = height - 35;

  if (right - left < 30 || bottom <= top) return;

  const minFrequency = 20;

  const maxFrequency = Math.min(
    20000,
    sampleRate / 2
  );

  const frequencyStep =
    sampleRate / SPECTRUM_FFT_SIZE;

  const minDb = -100;

  const maxDb =
    Math.ceil(
      Math.max(0, ...original, ...processed) / 20
    ) * 20;

  const logRange = Math.log10(
    maxFrequency / minFrequency
  );

  const xFor = (frequency) =>
    left +
    Math.log10(frequency / minFrequency) /
      logRange *
      (right - left);

  const yFor = (level) =>
    bottom -
    (Math.max(minDb, level) - minDb) /
      (maxDb - minDb) *
      (bottom - top);

  context.font = "12px system-ui, sans-serif";

  context.fillStyle =
    styles.getPropertyValue("--chart-text").trim() ||
    "#abb1bf";

  context.strokeStyle =
    styles.getPropertyValue("--chart-grid").trim() ||
    "#30343d";

  context.lineWidth = 1;
  context.beginPath();

  context.textAlign = "right";
  context.textBaseline = "middle";

  for (let db = minDb; db <= maxDb; db += 20) {
    const y = yFor(db);

    context.moveTo(left, y);
    context.lineTo(right, y);

    context.fillText(
      String(db),
      left - 6,
      y
    );
  }

  const ticks = [
    20,
    50,
    100,
    200,
    500,
    1000,
    2000,
    5000,
    10000,
    20000,
  ];

  let lastLabel = -Infinity;

  context.textAlign = "center";
  context.textBaseline = "alphabetic";

  for (const frequency of ticks) {
    if (frequency > maxFrequency) break;

    const x = xFor(frequency);

    context.moveTo(x, top);
    context.lineTo(x, bottom);

    if (x - lastLabel < 29) continue;

    const label =
      frequency < 1000
        ? String(frequency)
        : frequency / 1000 + "k";

    context.fillText(
      label,
      Math.min(x, width - 12),
      bottom + 15
    );

    lastLabel = x;
  }

  context.stroke();

  context.fillText(
    "Frequenza (Hz)",
    (left + right) / 2,
    height - 4
  );

  context.textAlign = "left";
  context.fillText("dBFS", 8, 12);

  function drawLine(levels, color, dash) {
    const firstBin = Math.ceil(
      minFrequency / frequencyStep
    );

    const lastBin = Math.min(
      levels.length - 1,
      Math.floor(maxFrequency / frequencyStep)
    );

    context.strokeStyle = color;
    context.lineWidth = 1.6;
    context.setLineDash(dash);
    context.beginPath();

    for (let bin = firstBin; bin <= lastBin; bin++) {
      const x = xFor(bin * frequencyStep);
      const y = yFor(levels[bin]);

      if (bin === firstBin) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }

    context.stroke();
  }

  drawLine(processed, processedColor, []);
  drawLine(original, originalColor, [5, 4]);

  context.setLineDash([]);
}

// CREAZIONE WAV PCM A 16 BIT

function quantizePcm16(sample) {
  return Math.max(
    -32768,
    Math.min(
      32767,
      Math.round(sample * 32768)
    )
  );
}

function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const blockAlign = channels * 2;
  const pcmSize = buffer.length * blockAlign;

  const multichannel = channels > 2;
  const formatSize = multichannel ? 40 : 16;

  const dataHeader = 20 + formatSize;
  const sampleStart = dataHeader + 8;
  const fileSize = sampleStart + pcmSize;

  if (fileSize - 8 > 0xffffffff) {
    throw new RangeError("WAV troppo grande.");
  }

  const bytes = new ArrayBuffer(fileSize);
  const view = new DataView(bytes);

  writeWavText(view, 0, "RIFF");
  view.setUint32(4, fileSize - 8, true);

  writeWavText(view, 8, "WAVE");
  writeWavText(view, 12, "fmt ");

  view.setUint32(16, formatSize, true);

  view.setUint16(
    20,
    multichannel ? 0xfffe : 1,
    true
  );

  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);

  view.setUint32(
    28,
    buffer.sampleRate * blockAlign,
    true
  );

  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);

  if (multichannel) {
    view.setUint16(36, 22, true);
    view.setUint16(38, 16, true);
    view.setUint32(40, 0, true);

    new Uint8Array(bytes, 44, 16).set([
      0x01, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x10, 0x00,
      0x80, 0x00, 0x00, 0xaa,
      0x00, 0x38, 0x9b, 0x71,
    ]);
  }

  writeWavText(view, dataHeader, "data");
  view.setUint32(dataHeader + 4, pcmSize, true);

  const samples = [];

  for (let channel = 0; channel < channels; channel++) {
    samples.push(buffer.getChannelData(channel));
  }

  let offset = sampleStart;
  let pcmPeak = 0;
  let pcmSumOfSquares = 0;
  let clipped = false;

  for (let frame = 0; frame < buffer.length; frame++) {
    for (const channel of samples) {
      const sample = channel[frame];

      if (Math.abs(sample) > 1) {
        clipped = true;
      }

      const pcm = quantizePcm16(sample);

      view.setInt16(offset, pcm, true);

      pcmPeak = Math.max(pcmPeak, Math.abs(pcm));
      pcmSumOfSquares += pcm * pcm;

      offset += 2;
    }
  }

  return {
    blob: new Blob([bytes], {
      type: "audio/wav",
    }),

    peak: pcmPeak / 32768,

    rms:
      Math.sqrt(
        pcmSumOfSquares /
        (buffer.length * channels)
      ) / 32768,

    clipped,
  };
}

function writeWavText(view, offset, value) {
  for (let index = 0; index < value.length; index++) {
    view.setUint8(
      offset + index,
      value.charCodeAt(index)
    );
  }
}

// CONFRONTO A/B

function updateComparisonButton() {
  switchVersionButton.disabled =
    isAppBusy() ||
    !originalUrl ||
    !processedUrl ||
    Boolean(
      originalAudio.error || processedAudio.error
    );

  switchVersionButton.textContent =
    referencePlayer === originalAudio
      ? "A/B · Passa all’elaborato"
      : "A/B · Passa all’originale";

  updateTransport();
}

function setComparisonReference(player) {
  referencePlayer = player;
  comparisonStatus.textContent = "";

  updateComparisonButton();
}

for (const player of mainPlayers) {
  player.addEventListener(
    "loadstart",
    updateComparisonButton
  );

  player.addEventListener(
    "error",
    updateComparisonButton
  );

  player.addEventListener("play", () => {
    setComparisonReference(player);
  });
}

switchVersionButton.addEventListener("click", async () => {
  updateComparisonButton();

  if (switchVersionButton.disabled) return;

  const source = referencePlayer;

  const destination =
    source === originalAudio
      ? processedAudio
      : originalAudio;

  const destinationBuffer =
    destination === originalAudio
      ? originalBuffer
      : processedBuffer;

  const time = source.currentTime;

  try {
    destination.currentTime =
      source.ended || time >= destinationBuffer.duration
        ? 0
        : time;

    await destination.play();
  } catch (error) {
    if (error.name !== "AbortError") {
      comparisonStatus.textContent =
        "Impossibile riprodurre l’altra versione.";
    }
  }
});

// PLAYER FISSO

function playerDuration(player) {
  if (
    Number.isFinite(player.duration) &&
    player.duration > 0
  ) {
    return player.duration;
  }

  const buffer =
    player === originalAudio
      ? originalBuffer
      : processedBuffer;

  return buffer?.duration || 0;
}

function formatClock(seconds) {
  const total = Math.max(
    0,
    Math.floor(
      Number.isFinite(seconds) ? seconds : 0
    )
  );

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);

  const remaining =
    String(total % 60).padStart(2, "0");

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remaining}`
    : `${minutes}:${remaining}`;
}

function updateTransport() {
  const player = referencePlayer;
  const isOriginal = player === originalAudio;

  const available = Boolean(
    isOriginal ? originalUrl : processedUrl
  );

  const busy = isAppBusy();
  const duration = playerDuration(player);

  const time = Math.max(
    0,
    Math.min(
      duration,
      player.currentTime || 0
    )
  );

  const playing =
    !player.paused && !player.ended;

  const unavailable =
    !available || Boolean(player.error);

  transportPlay.disabled =
    unavailable || (busy && !playing);

  transportStop.disabled =
    unavailable || duration === 0;

  transportPlay.dataset.playing =
    String(playing);

  transportPlay.setAttribute(
    "aria-label",
    playing ? "Pausa" : "Riproduci"
  );

  transportSeek.disabled =
    unavailable || busy || duration === 0;

  transportSeek.value =
    duration > 0
      ? String(
          Math.round(time / duration * 1000)
        )
      : "0";

  transportSeek.style.setProperty(
    "--range-progress",
    `${Number(transportSeek.value) / 10}%`
  );

  transportSeek.setAttribute(
    "aria-valuetext",
    `${formatClock(time)} di ${formatClock(duration)}`
  );

  transportCurrent.textContent =
    formatClock(time);

  transportDuration.textContent =
    formatClock(duration);

  transportName.textContent =
    originalUrl
      ? originalSourceName
      : "Nessun audio caricato";

  transportName.title =
    transportName.textContent;

  transportVersion.textContent =
    available
      ? (
          isOriginal
            ? (
                processedUrl
                  ? "Originale · Versione A"
                  : "Originale · Elabora per attivare A/B"
              )
            : "Elaborato · Versione B"
        )
      : "Carica un file o registra";

  listenProcessedButton.disabled =
    busy ||
    !processedUrl ||
    Boolean(processedAudio.error);

  listenProcessedButton.textContent =
    processedAudio.paused || processedAudio.ended
      ? "Ascolta elaborato"
      : "Pausa elaborato";
}

async function toggleTransportPlayer(player) {
  if (!player.paused && !player.ended) {
    player.pause();
    return;
  }

  try {
    if (player.ended) {
      player.currentTime = 0;
    }

    await player.play();
  } catch (error) {
    if (error.name !== "AbortError") {
      comparisonStatus.textContent =
        "Impossibile avviare la riproduzione di questo audio.";
    }
  }
}

transportPlay.addEventListener("click", () => {
  if (!transportPlay.disabled) {
    toggleTransportPlayer(referencePlayer);
  }
});

transportStop.addEventListener("click", () => {
  if (transportStop.disabled) return;

  referencePlayer.pause();
  referencePlayer.currentTime = 0;

  updateTransport();
});

listenProcessedButton.addEventListener("click", () => {
  if (!listenProcessedButton.disabled) {
    toggleTransportPlayer(processedAudio);
  }
});

transportSeek.addEventListener("input", () => {
  if (transportSeek.disabled) return;

  try {
    referencePlayer.currentTime =
      Number(transportSeek.value) /
      1000 *
      playerDuration(referencePlayer);

    updateTransport();
  } catch {
    comparisonStatus.textContent =
      "Attendi il caricamento dell’audio prima di spostarti.";
  }
});

function updateListeningVolume() {
  const volume = Number(transportVolume.value);

  originalAudio.volume = volume;
  processedAudio.volume = volume;

  transportVolume.style.setProperty(
    "--range-progress",
    `${volume * 100}%`
  );

  transportVolume.setAttribute(
    "aria-valuetext",
    `${Math.round(volume * 100)}%`
  );
}

transportVolume.addEventListener(
  "input",
  updateListeningVolume
);

for (const player of mainPlayers) {
  for (const event of [
    "loadedmetadata",
    "durationchange",
    "timeupdate",
    "play",
    "pause",
    "ended",
    "emptied",
  ]) {
    player.addEventListener(
      event,
      updateTransport
    );
  }
}

// CARICAMENTO DEI BRANI DELLA SEQUENZA

sequenceInput.addEventListener("change", async () => {
  const files = Array.from(sequenceInput.files);

  if (
    files.length === 0 ||
    sequenceSettings.disabled
  ) {
    return;
  }

  sequenceBusy = true;
  syncBusyControls();

  const added = [];
  const failed = [];

  try {
    audioContext ??= new AudioContext();

    for (let index = 0; index < files.length; index++) {
      const file = files[index];

      sequenceStatus.textContent =
        "Caricamento " +
        (index + 1) +
        " di " +
        files.length +
        "…";

      try {
        const bytes = await file.arrayBuffer();

        let buffer =
          await audioContext.decodeAudioData(bytes);

        if (buffer.numberOfChannels > 2) {
          const offline = new OfflineAudioContext(
            2,
            buffer.length,
            buffer.sampleRate
          );

          const source =
            offline.createBufferSource();

          source.buffer = buffer;
          source.connect(offline.destination);
          source.start(0);

          buffer = await offline.startRendering();
        }

        added.push({
          id: nextSequenceTrackId++,
          name: file.name,
          buffer,
        });
      } catch {
        failed.push(file.name);
      }
    }

    sequenceTracks.push(...added);
    refreshSequenceList();

    const messages = [];

    if (added.length > 0) {
      messages.push(
        added.length +
        " brani aggiunti. Premi Crea sequenza per applicare l’elenco."
      );
    }

    if (failed.length > 0) {
      messages.push(
        "Impossibile leggere questi file nel browser: " +
        failed.join(", ") +
        "."
      );
    }

    sequenceStatus.textContent =
      messages.join(" ");
  } catch (error) {
    sequenceStatus.textContent =
      "Impossibile aprire i file audio. Riprova con un WAV o un MP3.";

    console.error(error);
  } finally {
    sequenceInput.value = "";
    sequenceBusy = false;

    syncBusyControls();
  }
});

// RIORDINO E RIMOZIONE DEI BRANI

sequenceList.addEventListener("click", (event) => {
  const button = event.target.closest(
    "button[data-track-action]"
  );

  if (
    !button ||
    sequenceSettings.disabled
  ) {
    return;
  }

  const index = sequenceTracks.findIndex(
    (track) =>
      track.id === Number(button.dataset.trackId)
  );

  if (index < 0) return;

  const action = button.dataset.trackAction;

  if (action === "remove") {
    sequenceTracks.splice(index, 1);
  } else {
    const destination =
      action === "before"
        ? index - 1
        : index + 1;

    if (
      destination < 0 ||
      destination >= sequenceTracks.length
    ) {
      return;
    }

    const [track] = sequenceTracks.splice(index, 1);

    sequenceTracks.splice(destination, 0, track);
  }

  markSequenceChanged();
});

crossfadeSeconds.addEventListener(
  "input",
  markSequenceChanged
);

crossfadeCurve.addEventListener(
  "change",
  markSequenceChanged
);

// CREAZIONE DELLA SEQUENZA

createSequenceButton.addEventListener("click", async () => {
  if (
    sequenceSettings.disabled ||
    sequenceTracks.length < 2
  ) {
    return;
  }

  sequenceBusy = true;
  syncBusyControls();

  sequenceStatus.textContent =
    "Creazione della sequenza…";

  try {
    await new Promise(
      (resolve) => setTimeout(resolve, 0)
    );

    const plan = getSequencePlan(
      sequenceTracks,
      Number(crossfadeSeconds.value)
    );

    const mixed = mixSequence(
      sequenceTracks,
      plan,
      crossfadeCurve.value,
      audioContext
    );

    const peak = measurePeak(mixed);
    let attenuation = 0;

    if (peak > 1) {
      attenuation =
        20 * Math.log10(
          peak / dbToAmplitude(-1)
        );

      normalizePeak(mixed, -1);
    }

    const { blob } = encodeWav(mixed);

    await useOriginalSource("sequence", blob);

    if (!originalBuffer) {
      throw new Error(
        "Impossibile caricare la sequenza."
      );
    }

    sequenceStatus.textContent =
      "Sequenza pronta nel player Originale. " +
      "Premi Elabora audio per applicare gli effetti e scaricare il WAV." +
      (
        attenuation > 0
          ? " Livello ridotto di " +
            numbers.format(attenuation) +
            " dB per evitare clipping."
          : ""
      );
  } catch (error) {
    sequenceStatus.textContent =
      "Impossibile creare la sequenza. " +
      "Prova con file più brevi o con meno brani.";

    console.error(error);
  } finally {
    sequenceBusy = false;
    syncBusyControls();
  }
});

function markSequenceChanged() {
  refreshSequenceList();

  sequenceStatus.textContent =
    sequenceTracks.length >= 2
      ? "Premi Crea sequenza per applicare le modifiche."
      : "";
}

function refreshSequenceList() {
  sequenceList.replaceChildren();

  createSequenceButton.disabled =
    sequenceTracks.length < 2 ||
    recordingBusy ||
    sequenceBusy ||
    renderingBusy;

  if (sequenceTracks.length === 0) {
    sequenceInfo.textContent =
      "Nessun brano nella sequenza.";
    return;
  }

  const plan = getSequencePlan(
    sequenceTracks,
    Number(crossfadeSeconds.value)
  );

  sequenceTracks.forEach((track, index) => {
    const row = document.createElement("li");
    row.className = "sequence-track";

    const position = document.createElement("span");
    position.className = "track-position";
    position.textContent = String(index + 1);

    const details = document.createElement("div");
    details.className = "track-details";

    const name = document.createElement("span");
    name.className = "track-name";
    name.textContent = track.name;
    name.title = track.name;

    const duration = document.createElement("span");
    duration.className = "track-duration";

    duration.textContent =
      numbers.format(track.buffer.duration) +
      " s · " +
      (
        track.buffer.numberOfChannels === 1
          ? "Mono"
          : "Stereo"
      );

    details.append(name, duration);

    const actions = document.createElement("div");
    actions.className = "track-actions";

    actions.append(
      sequenceAction(
        "Prima",
        "before",
        track,
        index === 0
      ),

      sequenceAction(
        "Dopo",
        "after",
        track,
        index === sequenceTracks.length - 1
      ),

      sequenceAction(
        "Rimuovi",
        "remove",
        track,
        false
      )
    );

    row.append(
      position,
      details,
      actions
    );

    if (index < plan.overlaps.length) {
      const transition =
        document.createElement("span");

      transition.className = "track-transition";

      transition.textContent =
        "Crossfade verso il prossimo · " +
        numbers.format(
          plan.overlaps[index] / plan.sampleRate
        ) +
        " s";

      row.append(transition);
    }

    sequenceList.append(row);
  });

  sequenceInfo.textContent =
    sequenceTracks.length +
    " brani · Durata della sequenza " +
    numbers.format(
      plan.totalFrames / plan.sampleRate
    ) +
    " s" +
    (
      plan.adapted
        ? " · Dissolvenze adattate ai brani brevi."
        : ""
    );
}

function sequenceAction(
  label,
  action,
  track,
  disabled
) {
  const button = document.createElement("button");

  button.type = "button";
  button.textContent = label;

  button.dataset.trackAction = action;
  button.dataset.trackId = String(track.id);

  button.disabled = disabled;

  button.setAttribute(
    "aria-label",
    label + " · " + track.name
  );

  if (action === "remove") {
    button.className = "remove-track";
  }

  return button;
}

// PIANIFICAZIONE DELLE DISSOLVENZE

function getSequencePlan(tracks, seconds) {
  if (tracks.length === 0) {
    return {
      sampleRate: 0,
      overlaps: [],
      starts: [],
      totalFrames: 0,
      adapted: false,
    };
  }

  const sampleRate =
    tracks[0].buffer.sampleRate;

  const requested = tracks.slice(1).map(
    (track, index) => {
      const key =
        tracks[index].id + ":" + track.id;

      const duration =
        transitionDurations.get(key) ??
        seconds;

      return Math.max(
        0,
        Math.round(duration * sampleRate)
      );
    }
  );

  const overlaps = tracks.slice(1).map(
    (track, index) =>
      Math.min(
        requested[index],
        tracks[index].buffer.length,
        track.buffer.length
      )
  );

  for (
    let index = 1;
    index < tracks.length - 1;
    index++
  ) {
    const length = tracks[index].buffer.length;

    const combined =
      overlaps[index - 1] + overlaps[index];

    if (combined > length) {
      const scale = length / combined;

      overlaps[index - 1] = Math.floor(
        overlaps[index - 1] * scale
      );

      overlaps[index] = Math.floor(
        overlaps[index] * scale
      );
    }
  }

  const starts = [0];

  for (
    let index = 1;
    index < tracks.length;
    index++
  ) {
    starts.push(
      starts[index - 1] +
      tracks[index - 1].buffer.length -
      overlaps[index - 1]
    );
  }

  return {
    sampleRate,
    overlaps,
    starts,

    totalFrames:
      starts.at(-1) +
      tracks.at(-1).buffer.length,

    adapted: overlaps.some(
      (frames, index) =>
        frames < requested[index]
    ),
  };
}

function fadeCurve(length, incoming, curve) {
  const values = new Float32Array(length);

  for (let frame = 0; frame < length; frame++) {
    const progress =
      length === 1
        ? 0.5
        : frame / (length - 1);

    if (curve === "equal-power") {
      values[frame] =
        incoming
          ? Math.sin(progress * Math.PI / 2)
          : Math.cos(progress * Math.PI / 2);
    } else {
      values[frame] =
        incoming
          ? progress
          : 1 - progress;
    }
  }

  return values;
}

function mixSequence(
  tracks,
  plan,
  curve,
  context
) {
  const output = context.createBuffer(
    2,
    plan.totalFrames,
    plan.sampleRate
  );

  tracks.forEach((track, index) => {
    const buffer = track.buffer;
    const start = plan.starts[index];

    const fadeInLength =
      plan.overlaps[index - 1] || 0;

    const fadeOutLength =
      plan.overlaps[index] || 0;

    const fadeOutStart =
      buffer.length - fadeOutLength;

    const incoming = fadeCurve(
      fadeInLength,
      true,
      curve
    );

    const outgoing = fadeCurve(
      fadeOutLength,
      false,
      curve
    );

    for (let channel = 0; channel < 2; channel++) {
      const source = buffer.getChannelData(
        buffer.numberOfChannels === 1
          ? 0
          : channel
      );

      const target =
        output.getChannelData(channel);

      for (
        let frame = 0;
        frame < fadeInLength;
        frame++
      ) {
        target[start + frame] +=
          source[frame] * incoming[frame];
      }

      for (
        let frame = fadeInLength;
        frame < fadeOutStart;
        frame++
      ) {
        target[start + frame] += source[frame];
      }

      for (
        let frame = 0;
        frame < fadeOutLength;
        frame++
      ) {
        target[start + fadeOutStart + frame] +=
          source[fadeOutStart + frame] *
          outgoing[frame];
      }
    }
  });

  return output;
}

// WAVEFORM INTERATTIVE

function initializeWaveforms() {
  if (document.querySelector(".waveform-editor")) {
    return;
  }

  const views = [];
  const players = mainPlayers;

  let selection = null;
  let looping = false;
  let animation = 0;

  let lastOriginal = null;
  let lastProcessed = null;

  const busy = isAppBusy;

  const seconds = (time) =>
    numbers.format(time) + " s";

  const commonDuration = () =>
    processedBuffer
      ? Math.min(
          originalBuffer?.duration || 0,
          processedBuffer.duration
        )
      : originalBuffer?.duration || 0;

  const maximumZoom = (view) =>
    Math.max(
      1,
      Math.min(
        16,
        2 ** Math.floor(
          Math.log2(
            16000 /
            Math.max(
              1,
              view.viewport.clientWidth *
              (window.devicePixelRatio || 1)
            )
          )
        )
      )
    );

  function paint() {
    for (const view of views) {
      const buffer = view.getBuffer();
      const duration = buffer?.duration || 0;

      const time = Math.min(
        duration,
        Math.max(
          0,
          view.audio.currentTime || 0
        )
      );

      const position =
        duration > 0
          ? time / duration * 100
          : 0;

      const available =
        Boolean(buffer) && !busy();

      view.playhead.style.left =
        `${position}%`;

      view.playhead.hidden = !buffer;

      view.viewport.setAttribute(
        "aria-valuemin",
        "0"
      );

      view.viewport.setAttribute(
        "aria-valuemax",
        String(duration)
      );

      view.viewport.setAttribute(
        "aria-valuenow",
        String(time)
      );

      view.viewport.setAttribute(
        "aria-valuetext",
        seconds(time) + " di " + seconds(duration)
      );

      view.viewport.setAttribute(
        "aria-disabled",
        String(!available)
      );

      view.zoomOut.disabled =
        !available || view.zoom === 1;

      view.zoomIn.disabled =
        !available ||
        view.zoom >= maximumZoom(view);

      view.fit.disabled =
        !available || view.zoom === 1;

      view.zoomLabel.textContent =
        view.zoom + "×";

      view.loop.disabled =
        !available || !selection;

      view.clear.disabled =
        !available || !selection;

      view.loop.setAttribute(
        "aria-pressed",
        String(looping)
      );

      view.loop.textContent =
        looping
          ? "Loop attivo"
          : "Loop selezione";

      view.selectionLabel.textContent =
        selection
          ? seconds(selection.start) +
            " – " +
            seconds(selection.end)
          : "Nessun intervallo selezionato";

      view.band.hidden =
        !selection || !duration;

      if (selection && duration) {
        view.band.style.left =
          `${selection.start / duration * 100}%`;

        view.band.style.width =
          `${(selection.end - selection.start) / duration * 100}%`;
      }
    }
  }

  function draw(view) {
    const buffer = view.getBuffer();

    view.ruler.replaceChildren();

    if (
      !buffer ||
      view.canvas.clientWidth === 0
    ) {
      return;
    }

    drawWaveform(view.canvas, buffer);

    const ticks = Math.max(
      2,
      Math.floor(
        view.canvas.clientWidth / 90
      )
    );

    for (let index = 0; index <= ticks; index++) {
      const label =
        document.createElement("span");

      const time =
        buffer.duration * index / ticks;

      label.textContent =
        time < 60
          ? seconds(time)
          : formatClock(time);

      label.style.left =
        `${index / ticks * 100}%`;

      label.style.transform =
        index === 0
          ? "none"
          : index === ticks
            ? "translateX(-100%)"
            : "translateX(-50%)";

      view.ruler.append(label);
    }
  }

  function setZoom(view, zoom) {
    const width = view.viewport.clientWidth;

    const center =
      (view.viewport.scrollLeft + width / 2) /
      Math.max(
        width,
        view.content.scrollWidth
      );

    view.zoom = Math.max(
      1,
      Math.min(
        maximumZoom(view),
        zoom
      )
    );

    view.content.style.width =
      `${view.zoom * 100}%`;

    view.viewport.scrollLeft =
      view.zoom === 1
        ? 0
        : Math.max(
            0,
            center * width * view.zoom -
            width / 2
          );

    draw(view);
    paint();
  }

  function synchronize() {
    const originalChanged =
      lastOriginal !== originalBuffer;

    const processedChanged =
      lastProcessed !== processedBuffer;

    if (originalChanged) {
      selection = null;
      looping = false;
    }

    if (selection) {
      selection.end = Math.min(
        selection.end,
        commonDuration()
      );

      if (
        selection.end - selection.start < 0.05
      ) {
        selection = null;
        looping = false;
      }
    }

    lastOriginal = originalBuffer;
    lastProcessed = processedBuffer;

    views.forEach((view, index) => {
      if (
        originalChanged ||
        (index === 1 && processedChanged)
      ) {
        view.drag = null;
        setZoom(view, 1);
      }
    });

    paint();
  }

  function seek(view, time) {
    const duration =
      view.getBuffer()?.duration || 0;

    if (!duration || busy()) return;

    const target = Math.max(
      0,
      Math.min(duration, time)
    );

    if (
      selection &&
      (
        target < selection.start ||
        target >= selection.end
      )
    ) {
      looping = false;
    }

    players.forEach((player) => {
      if (player !== view.audio) {
        player.pause();
      }
    });

    view.audio.currentTime = target;

    setComparisonReference(view.audio);
    paint();
  }

  function createView(
    canvas,
    audio,
    getBuffer,
    name
  ) {
    const editor =
      document.createElement("div");

    editor.className = "waveform-editor";

    editor.innerHTML = `
      <div class="waveform-toolbar">
        <button
          type="button"
          class="waveform-zoom-out"
        >−</button>

        <span class="waveform-zoom-label">1×</span>

        <button
          type="button"
          class="waveform-zoom-in"
        >+</button>

        <button
          type="button"
          class="waveform-fit"
        >Vista completa</button>
      </div>

      <div
        class="waveform-viewport"
        tabindex="0"
        role="slider"
      >
        <div class="waveform-content">
          <div class="waveform-selection-band" hidden></div>
          <div class="waveform-playhead" hidden></div>
          <div class="waveform-ruler" aria-hidden="true"></div>
        </div>
      </div>

      <p class="waveform-help">
        Clic per spostare l’ascolto.
        Trascina con il mouse per selezionare un intervallo.
        Con lo zoom puoi scorrere orizzontalmente.
      </p>

      <div class="waveform-selection-controls">
        <span class="waveform-selection-label"></span>

        <button
          type="button"
          class="waveform-loop"
          aria-pressed="false"
        >Loop selezione</button>

        <button
          type="button"
          class="waveform-clear"
        >Cancella selezione</button>
      </div>
    `;

    canvas.before(editor);

    const find = (selector) =>
      editor.querySelector(selector);

    const view = {
      canvas,
      audio,
      getBuffer,

      zoom: 1,
      drag: null,

      viewport: find(".waveform-viewport"),
      content: find(".waveform-content"),
      ruler: find(".waveform-ruler"),

      band: find(".waveform-selection-band"),
      playhead: find(".waveform-playhead"),

      zoomOut: find(".waveform-zoom-out"),
      zoomIn: find(".waveform-zoom-in"),
      zoomLabel: find(".waveform-zoom-label"),

      fit: find(".waveform-fit"),
      loop: find(".waveform-loop"),
      clear: find(".waveform-clear"),

      selectionLabel: find(
        ".waveform-selection-label"
      ),
    };

    view.content.prepend(canvas);

    view.viewport.setAttribute(
      "aria-label",
      "Posizione nella waveform " + name
    );

    view.viewport.setAttribute(
      "aria-orientation",
      "horizontal"
    );

    const help = find(".waveform-help");
    help.id = canvas.id + "-help";

    view.viewport.setAttribute(
      "aria-describedby",
      help.id
    );

    view.zoomIn.setAttribute(
      "aria-label",
      "Aumenta zoom " + name
    );

    view.zoomOut.setAttribute(
      "aria-label",
      "Riduci zoom " + name
    );

    view.zoomIn.addEventListener("click", () => {
      setZoom(view, view.zoom * 2);
    });

    view.zoomOut.addEventListener("click", () => {
      setZoom(view, view.zoom / 2);
    });

    view.fit.addEventListener("click", () => {
      setZoom(view, 1);
    });

    view.clear.addEventListener("click", () => {
      selection = null;
      looping = false;

      paint();
    });

    view.loop.addEventListener("click", () => {
      if (!selection || busy()) return;

      looping = !looping;

      if (looping) {
        const active =
          players.includes(referencePlayer)
            ? referencePlayer
            : audio;

        if (
          active.currentTime < selection.start ||
          active.currentTime >= selection.end
        ) {
          active.currentTime = selection.start;
        }
      }

      paint();
      startAnimation();
    });

    const timeAt = (clientX) => {
      const rectangle =
        canvas.getBoundingClientRect();

      const duration =
        getBuffer()?.duration || 0;

      return Math.max(
        0,
        Math.min(
          duration,
          (clientX - rectangle.left) /
          Math.max(1, rectangle.width) *
          duration
        )
      );
    };

    canvas.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !getBuffer() ||
          busy() ||
          event.button !== 0
        ) {
          return;
        }

        view.drag = {
          start: timeAt(event.clientX),
          x: event.clientX,
          moved: false,
          touch: event.pointerType === "touch",
          buffer: getBuffer(),
        };

        if (!view.drag.touch) {
          event.preventDefault();

          canvas.setPointerCapture(
            event.pointerId
          );

          view.viewport.focus({
            preventScroll: true,
          });
        }
      }
    );

    canvas.addEventListener(
      "pointermove",
      (event) => {
        const drag = view.drag;
        if (!drag) return;

        if (
          Math.abs(event.clientX - drag.x) > 4
        ) {
          drag.moved = true;
        }

        if (
          !drag.moved ||
          drag.touch ||
          drag.buffer !== getBuffer()
        ) {
          return;
        }

        const end = timeAt(event.clientX);
        const maximum = commonDuration();

        const start = Math.min(
          maximum,
          Math.min(drag.start, end)
        );

        const finish = Math.min(
          maximum,
          Math.max(drag.start, end)
        );

        selection =
          finish - start >= 0.05
            ? { start, end: finish }
            : null;

        looping = false;
        paint();
      }
    );

    canvas.addEventListener(
      "pointerup",
      (event) => {
        const drag = view.drag;
        view.drag = null;

        if (
          !drag ||
          drag.buffer !== getBuffer() ||
          busy()
        ) {
          return;
        }

        if (!drag.moved) {
          seek(
            view,
            timeAt(event.clientX)
          );
        }
      }
    );

    canvas.addEventListener(
      "pointercancel",
      () => {
        view.drag = null;
      }
    );

    view.viewport.addEventListener(
      "keydown",
      (event) => {
        if (!getBuffer() || busy()) return;

        const step = event.shiftKey ? 1 : 0.1;
        let time = audio.currentTime;

        if (event.key === "ArrowLeft") {
          time -= step;
        } else if (event.key === "ArrowRight") {
          time += step;
        } else if (event.key === "Home") {
          time = 0;
        } else if (event.key === "End") {
          time = getBuffer().duration;
        } else {
          return;
        }

        event.preventDefault();
        seek(view, time);
      }
    );

    if (typeof ResizeObserver === "function") {
      const resize = new ResizeObserver(() => {
        if (
          view.zoom > maximumZoom(view)
        ) {
          setZoom(
            view,
            maximumZoom(view)
          );
        } else {
          draw(view);
          paint();
        }
      });

      resize.observe(view.viewport);
    }

    views.push(view);
  }

  function startAnimation() {
    if (
      animation ||
      !players.some(
        (audio) =>
          !audio.paused && !audio.ended
      )
    ) {
      return;
    }

    animation = requestAnimationFrame(tick);
  }

  function tick() {
    animation = 0;

    for (const view of views) {
      const audio = view.audio;

      if (audio.paused || audio.ended) {
        continue;
      }

      enforceLoop(audio);

      if (!view.drag && view.zoom > 1) {
        const position =
          audio.currentTime /
          (view.getBuffer()?.duration || 1) *
          view.content.scrollWidth;

        if (
          position < view.viewport.scrollLeft ||
          position >
            view.viewport.scrollLeft +
            view.viewport.clientWidth -
            10
        ) {
          view.viewport.scrollLeft = Math.max(
            0,
            position -
            view.viewport.clientWidth / 3
          );
        }
      }
    }

    paint();
    startAnimation();
  }

  function enforceLoop(audio) {
    if (
      looping &&
      selection &&
      !audio.paused &&
      !audio.ended &&
      (
        audio.currentTime >= selection.end ||
        audio.currentTime < selection.start
      )
    ) {
      audio.currentTime = selection.start;
    }
  }

  createView(
    waveform,
    originalAudio,
    () => originalBuffer,
    "originale"
  );

  createView(
    processedWaveform,
    processedAudio,
    () => processedBuffer,
    "elaborata"
  );

  const changes =
    new MutationObserver(synchronize);

  for (const element of [
    originalAnalysis,
    processedResult,
  ]) {
    changes.observe(element, {
      attributes: true,
      attributeFilter: ["hidden"],
    });
  }

  changes.observe(recordButton, {
    attributes: true,
    attributeFilter: ["disabled"],
  });

  for (const audio of players) {
    audio.addEventListener("play", () => {
      synchronize();
      startAnimation();
    });

    audio.addEventListener("timeupdate", () => {
      enforceLoop(audio);
      paint();
    });

    for (const event of [
      "pause",
      "loadedmetadata",
      "emptied",
    ]) {
      audio.addEventListener(event, paint);
    }

    audio.addEventListener("ended", () => {
      if (
        !looping ||
        !selection ||
        busy()
      ) {
        return;
      }

      audio.currentTime = selection.start;

      audio.play().catch(() => {
        looping = false;
        paint();
      });
    });
  }

  window.addEventListener("pagehide", () => {
    cancelAnimationFrame(animation);
    animation = 0;
  });

  synchronize();
}

// ANTEPRIMA DELLE TRANSIZIONI

function initializeTransitionPreview() {
  if (
    document.querySelector(".transition-preview")
  ) {
    return;
  }

  const panel =
    document.createElement("div");

  panel.className = "transition-preview";
  panel.hidden = true;

  const title =
    document.createElement("p");

  const player =
    document.createElement("audio");

  player.controls = true;

  player.setAttribute(
    "aria-label",
    "Anteprima della transizione"
  );

  const close =
    document.createElement("button");

  close.type = "button";
  close.textContent = "Chiudi anteprima";

  panel.append(
    title,
    player,
    close
  );

  sequenceSettings.after(panel);

  let previewUrl = null;

  function clearPreview() {
    player.pause();
    player.removeAttribute("src");
    player.load();

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    previewUrl = null;
    panel.hidden = true;
  }

  function addButtons() {
    clearPreview();

    sequenceList
      .querySelectorAll(".sequence-track")
      .forEach((row, index) => {
        if (
          index >= sequenceTracks.length - 1 ||
          row.querySelector(
            "[data-preview-transition]"
          )
        ) {
          return;
        }

        const button =
          document.createElement("button");

        button.type = "button";
        button.textContent = "Ascolta transizione";

        button.dataset.previewTransition =
          String(sequenceTracks[index].id);

        button.setAttribute(
          "aria-label",
          "Ascolta transizione da " +
          sequenceTracks[index].name +
          " a " +
          sequenceTracks[index + 1].name
        );

        row.querySelector(
          ".track-actions"
        ).append(button);
      });
  }

  function buildPreview(index) {
    const plan = getSequencePlan(
      sequenceTracks,
      Number(crossfadeSeconds.value)
    );

    const sampleRate = plan.sampleRate;

    const fadeStart =
      plan.starts[index + 1];

    const fadeEnd =
      fadeStart + plan.overlaps[index];

    const begin = Math.max(
      0,
      fadeStart -
      Math.round(2 * sampleRate)
    );

    const end = Math.min(
      plan.totalFrames,
      fadeEnd +
      Math.round(2 * sampleRate)
    );

    const output = audioContext.createBuffer(
      2,
      end - begin,
      sampleRate
    );

    const target = [
      output.getChannelData(0),
      output.getChannelData(1),
    ];

    sequenceTracks.forEach(
      (track, trackIndex) => {
        const buffer = track.buffer;

        const trackStart =
          plan.starts[trackIndex];

        const first = Math.max(
          0,
          begin - trackStart
        );

        const last = Math.min(
          buffer.length,
          end - trackStart
        );

        if (last <= first) return;

        const inLength =
          plan.overlaps[trackIndex - 1] || 0;

        const outLength =
          plan.overlaps[trackIndex] || 0;

        const outStart =
          buffer.length - outLength;

        const incoming = fadeCurve(
          inLength,
          true,
          crossfadeCurve.value
        );

        const outgoing = fadeCurve(
          outLength,
          false,
          crossfadeCurve.value
        );

        for (
          let channel = 0;
          channel < 2;
          channel++
        ) {
          const samples = buffer.getChannelData(
            buffer.numberOfChannels === 1
              ? 0
              : channel
          );

          for (
            let frame = first;
            frame < last;
            frame++
          ) {
            const gain =
              frame < inLength
                ? incoming[frame]
                : frame >= outStart
                  ? outgoing[frame - outStart]
                  : 1;

            target[channel][
              trackStart + frame - begin
            ] += samples[frame] * gain;
          }
        }
      }
    );

    const reduced =
      measurePeak(output) > 1;

    if (reduced) {
      normalizePeak(output, -1);
    }

    return {
      output,
      reduced,
    };
  }

  sequenceList.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest(
        "button[data-preview-transition]"
      );

      if (
        !button ||
        sequenceSettings.disabled
      ) {
        return;
      }

      const index = sequenceTracks.findIndex(
        (track) =>
          track.id === Number(
            button.dataset.previewTransition
          )
      );

      if (
        index < 0 ||
        index >= sequenceTracks.length - 1
      ) {
        return;
      }

      clearPreview();

      try {
        const { output, reduced } =
          buildPreview(index);

        const { blob } = encodeWav(output);
        const nextUrl = URL.createObjectURL(blob);

        previewUrl = nextUrl;
        player.src = nextUrl;

        title.textContent =
          "Anteprima · " +
          sequenceTracks[index].name +
          " → " +
          sequenceTracks[index + 1].name +
          " · " +
          numbers.format(output.duration) +
          " s · Prima degli effetti" +
          (
            reduced
              ? " · Livello ridotto per evitare clipping"
              : ""
          );

        panel.hidden = false;

        player.play().catch((error) => {
          if (
            previewUrl === nextUrl &&
            error.name !== "AbortError"
          ) {
            title.textContent +=
              " · Premi Play nell’anteprima per ascoltare.";
          }
        });
      } catch (error) {
        title.textContent =
          "Impossibile preparare questa transizione.";

        panel.hidden = false;

        console.error(error);
      }
    }
  );

  player.addEventListener("play", () => {
    pauseMainPlayers();
  });

  originalAudio.addEventListener("play", () => {
    player.pause();
  });

  processedAudio.addEventListener("play", () => {
    player.pause();
  });

  close.addEventListener(
    "click",
    clearPreview
  );

  fileInput.addEventListener(
    "change",
    clearPreview
  );

  sourceSelect.addEventListener(
    "change",
    clearPreview
  );

  window.addEventListener(
    "pagehide",
    clearPreview
  );

  const listChanges =
    new MutationObserver(addButtons);

  listChanges.observe(sequenceList, {
    childList: true,
  });

  const busyChanges = new MutationObserver(() => {
    if (isAppBusy()) {
      clearPreview();
    }
  });

  busyChanges.observe(recordButton, {
    attributes: true,
    attributeFilter: ["disabled"],
  });

  addButtons();
}

// DURATA DEL CROSSFADE PER OGNI COPPIA

function initializePairCrossfades() {
  if (sequenceList.dataset.pairFadesReady) {
    return;
  }

  sequenceList.dataset.pairFadesReady = "true";

  const durations = transitionDurations;

  function addControls() {
    sequenceList
      .querySelectorAll(".sequence-track")
      .forEach((row, index) => {
        if (
          index >= sequenceTracks.length - 1 ||
          row.querySelector("[data-pair-fade]")
        ) {
          return;
        }

        const first = sequenceTracks[index];
        const second = sequenceTracks[index + 1];

        const key =
          first.id + ":" + second.id;

        const host = row.querySelector(
          ".track-transition"
        );

        if (!host) return;

        const label =
          document.createElement("label");

        label.textContent =
          "Durata richiesta per questo passaggio (s)";

        label.className = "pair-fade-label";

        const input =
          document.createElement("input");

        input.type = "number";
        input.min = "0";
        input.max = "12";
        input.step = "0.1";

        input.id =
          "pair-fade-" +
          first.id +
          "-" +
          second.id;

        input.dataset.pairFade = key;

        input.value = String(
          durations.get(key) ??
          Number(crossfadeSeconds.value)
        );

        input.className = "pair-fade-input";

        label.htmlFor = input.id;

        const reset =
          document.createElement("button");

        reset.type = "button";
        reset.textContent = "Usa durata generale";

        reset.dataset.resetPairFade = key;
        reset.disabled = !durations.has(key);

        host.append(
          label,
          input,
          reset
        );
      });
  }

  sequenceList.addEventListener(
    "change",
    (event) => {
      const input = event.target;

      if (
        !input.matches("input[data-pair-fade]") ||
        sequenceSettings.disabled
      ) {
        return;
      }

      const value = Number(input.value);

      if (
        input.value.trim() === "" ||
        !Number.isFinite(value)
      ) {
        input.value = String(
          durations.get(
            input.dataset.pairFade
          ) ??
          Number(crossfadeSeconds.value)
        );

        return;
      }

      durations.set(
        input.dataset.pairFade,
        Math.max(
          0,
          Math.min(
            12,
            Math.round(value * 10) / 10
          )
        )
      );

      markSequenceChanged();
    }
  );

  sequenceList.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest(
        "button[data-reset-pair-fade]"
      );

      if (
        !button ||
        sequenceSettings.disabled
      ) {
        return;
      }

      durations.delete(
        button.dataset.resetPairFade
      );

      markSequenceChanged();
    }
  );

  const changes =
    new MutationObserver(addControls);

  changes.observe(sequenceList, {
    childList: true,
  });

  addControls();
}

// AVVIO DELL’APPLICAZIONE

function initializeApp() {
  updateListeningVolume();
  syncBusyControls();
  refreshSequenceList();

  initializeWaveforms();
  initializeTransitionPreview();
  initializePairCrossfades();
}

initializeApp();