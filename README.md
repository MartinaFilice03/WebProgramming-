# Audio Studio — Web Audio Mastering & Multitrack Sequencer

Applicazione web client-side sviluppata in **HTML5, CSS3 e JavaScript vanilla** per l'acquisizione, l'elaborazione, l'analisi visiva e l'esportazione di tracce audio direttamente dal browser, senza dipendenze esterne.

Progetto realizzato per il corso di **Web Programming**.

---

## Funzionalità principali

### 1. Acquisizione audio
- **Caricamento file:** importazione di file audio locali (`WAV`, `MP3`, `OGG` e formati supportati dal browser).
- **Registrazione microfono:** acquisizione diretta tramite `MediaDevices.getUserMedia` e `MediaRecorder`, con decodifica automatica nel buffer sorgente e controlli dedicati per fermare la registrazione, accedere all'ultima registrazione effettuata e ascoltarla.
- **Gestione conflitti e stato:** stop/pausa automatica delle riproduzioni o funzionalità in corso quando si avvia un'altra azione, evitando sovrapposizioni.

### 2. Elaborazione e mastering (Web Audio API)
- **Catena DSP:** controlli su **Gain** (sempre attivo sull'intero segnale), **Equalizzatore a 3 bande** (Basse, Medie, Alte), **Compressore dinamico** (soglia e rapporto) ed **Eco / Delay**.
- **Rendering offline:** elaborazione non distruttiva tramite `OfflineAudioContext` a partire dal buffer originale (`originalBuffer`), così da poter modificare i parametri ripartendo sempre dalla sorgente iniziale senza sovrascriverla.
- **Post-processing sul buffer:**
  - **Normalizzazione** al livello di picco selezionato (es. `-1 dBFS`).
  - **Limiter** per prevenire il clipping digitale oltre la soglia impostata (evitando il superamento di `0 dBFS`).
- **Esportazione:** download diretto del risultato elaborato in formato **WAV** pronto all'uso.

### 3. Analisi visiva e confronto A/B
- **Forme d'onda interattive (`<canvas>`):** visualizzazione comparativa tra traccia originale ed elaborata, con durata, picco, energia media (**RMS**), spostamento/navigazione temporale, zoom, selezione di intervalli, riproduzione in **loop** e **cancella selezione** per rimuovere l'intervallo selezionato.
- **Spettro in frequenza (FFT):** confronto grafico in dBFS tra segnale originale ed elaborato da `20 Hz` fino al limite di Nyquist (`sampleRate / 2`), con finestra di **Hann** per ridurre la dispersione spettrale (*spectral leakage*).
- **Confronto immediato A/B:** passaggio rapido tra audio originale ed elaborato durante l'ascolto.

### 4. Sequenza multitraccia con crossfade
- Possibilità di lavorare su un singolo audio oppure creare una sequenza con due o più tracce audio.
- Riordino della scaletta prima di generare la sequenza.
- Configurazione della durata del **crossfade** e scelta tra curva **lineare** o **a potenza costante** (andamento sinusoidale), con calcolo della durata totale dato dalla somma delle durate meno la sovrapposizione per sfumare senza stacchi o pause secche.
- Generazione del mix unico pronto per l'ascolto, l'elaborazione o il download.

---

## Struttura del repository

- `index.html`: struttura semantica dell'interfaccia e controlli.
- `style.css`: layout responsive, tema scuro e stili dei componenti.
- `app.js`: logica applicativa, Web Audio API, DSP e rendering Canvas.
- `AudioStudio_Presentazione.pptx`: presentazione del progetto.
- `ReportWebProgramming_Filice.pdf`: relazione tecnica completa.
- `README.md`: documentazione del repository.

---

## Avvio in locale

Poiché l'applicazione utilizza le **Web Audio API** e l'accesso al microfono, va avviata tramite un server HTTP locale (e non aprendo `index.html` direttamente via `file://`):

1. Apri il terminale nella cartella del progetto e avvia il server HTTP locale con il comando `cd ~/Desktop/audio-mastering && python3 -m http.server 8000 --bind 127.0.0.1`.
2. Apri il browser all'indirizzo `http://127.0.0.1:8000/`.
3. Consenti l'accesso al microfono dal browser se vuoi testare la registrazione diretta.
