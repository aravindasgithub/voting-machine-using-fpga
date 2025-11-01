(() => {
    const el = {
        p1Value: document.getElementById('p1Value'),
        p2Value: document.getElementById('p2Value'),
        barP1: document.getElementById('barP1'),
        barP2: document.getElementById('barP2'),
        winnerText: document.getElementById('winnerText'),
        deltaText: document.getElementById('deltaText'),
        log: document.getElementById('log'),
        btnConnect: document.getElementById('btnConnect'),
        btnDisconnect: document.getElementById('btnDisconnect'),
        baud: document.getElementById('baud'),
        serialStatus: document.getElementById('serialStatus'),
        manualLine: document.getElementById('manualLine'),
        btnInject: document.getElementById('btnInject'),
        btnDemo: document.getElementById('btnDemo'),
        btnDemoStop: document.getElementById('btnDemoStop'),
        manualPanel: document.getElementById('manualPanel'),
    };

    let counts = { p1: 0, p2: 0 };
    let port = null;
    let reader = null;
    let demoInterval = null;

    function appendLog(line) {
        const time = new Date().toLocaleTimeString();
        el.log.textContent += `[${time}] ${line}\n`;
        el.log.scrollTop = el.log.scrollHeight;
    }

    function parseLine(line) {
        // Accept variations like P1=085,p2=086 or p1=85,P2=86
        // Return null if not matched
        try {
            const norm = line.trim();
            const m1 = /p1\s*=\s*(\d+)/i.exec(norm);
            const m2 = /p2\s*=\s*(\d+)/i.exec(norm);
            if (!m1 || !m2) return null;
            const v1 = parseInt(m1[1], 10);
            const v2 = parseInt(m2[1], 10);
            if (Number.isNaN(v1) || Number.isNaN(v2)) return null;
            return { p1: v1, p2: v2 };
        } catch (e) {
            return null;
        }
    }

    async function sendToServer(data) {
        try {
            await fetch('http://localhost:3000/api/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
        } catch (err) {
            // Server not running or network error - silently fail
            console.log('Server not available:', err.message);
        }
    }

    function updateUI(newCounts) {
        counts = newCounts;
        const { p1, p2 } = counts;
        el.p1Value.textContent = String(p1).padStart(3, '0');
        el.p2Value.textContent = String(p2).padStart(3, '0');

        const max = Math.max(1, p1, p2);
        const w1 = Math.round((p1 / max) * 100);
        const w2 = Math.round((p2 / max) * 100);
        el.barP1.style.width = `${w1}%`;
        el.barP2.style.width = `${w2}%`;

        if (p1 === p2) {
            el.winnerText.textContent = 'Tie';
            el.deltaText.textContent = '—';
        } else if (p1 > p2) {
            el.winnerText.textContent = `Winner: P1`;
            el.deltaText.textContent = `Lead by ${p1 - p2}`;
        } else {
            el.winnerText.textContent = `Winner: P2`;
            el.deltaText.textContent = `Lead by ${p2 - p1}`;
        }

        // Send to mobile server
        sendToServer({ p1, p2 });
    }

    async function connectSerial() {
        if (!('serial' in navigator)) {
            alert('Web Serial API not supported. Use Chrome/Edge on desktop.');
            return;
        }
        try {
            port = await navigator.serial.requestPort();
            const baudRate = parseInt(el.baud.value, 10);
            await port.open({ baudRate });
            el.btnConnect.disabled = true;
            el.btnDisconnect.disabled = false;
            el.serialStatus.textContent = `Connected @ ${baudRate} baud`;
            appendLog('Serial connected');
            readLoop();
        } catch (err) {
            appendLog(`Connect error: ${err.message || err}`);
        }
    }

    async function disconnectSerial() {
        try {
            if (reader) {
                await reader.cancel();
                reader = null;
            }
            if (port) {
                await port.close();
                port = null;
            }
            el.btnConnect.disabled = false;
            el.btnDisconnect.disabled = true;
            el.serialStatus.textContent = 'Not connected';
            appendLog('Serial disconnected');
        } catch (err) {
            appendLog(`Disconnect error: ${err.message || err}`);
        }
    }

    async function readLoop() {
        const textDecoder = new TextDecoderStream();
        const readableClosed = port.readable.pipeTo(textDecoder.writable);
        const readerLocal = textDecoder.readable.getReader();
        reader = readerLocal;
        let buffer = '';
        try {
            for (;;) {
                const { value, done } = await readerLocal.read();
                if (done) break;
                buffer += value;
                let idx;
                while ((idx = buffer.indexOf('\n')) !== -1) {
                    const line = buffer.slice(0, idx).replace(/[\r\n]+$/, '');
                    buffer = buffer.slice(idx + 1);
                    if (!line.trim()) continue;
                    appendLog(line);
                    const parsed = parseLine(line);
                    if (parsed) updateUI(parsed);
                }
            }
        } catch (err) {
            appendLog(`Read error: ${err.message || err}`);
        } finally {
            try { await readableClosed; } catch {}
            if (reader === readerLocal) reader = null;
        }
    }

    function injectManual() {
        const line = el.manualLine.value || '';
        if (!line.trim()) return;
        appendLog(`[manual] ${line}`);
        const parsed = parseLine(line);
        if (parsed) updateUI(parsed);
    }

    function startDemo() {
        if (demoInterval) return;
        let p1 = 0, p2 = 0;
        demoInterval = setInterval(() => {
            // Random walk demo
            p1 += Math.random() < 0.55 ? 1 : 0;
            p2 += Math.random() < 0.55 ? 1 : 0;
            const line = `P1=${String(p1).padStart(3,'0')},p2=${String(p2).padStart(3,'0')}`;
            appendLog(`[demo] ${line}`);
            updateUI({ p1, p2 });
        }, 700);
        el.btnDemo.disabled = true;
        el.btnDemoStop.disabled = false;
    }

    function stopDemo() {
        if (!demoInterval) return;
        clearInterval(demoInterval);
        demoInterval = null;
        el.btnDemo.disabled = false;
        el.btnDemoStop.disabled = true;
    }

    // Wire up events
    el.btnConnect.addEventListener('click', connectSerial);
    el.btnDisconnect.addEventListener('click', disconnectSerial);
    el.btnInject.addEventListener('click', injectManual);
    el.btnDemo.addEventListener('click', startDemo);
    el.btnDemoStop.addEventListener('click', stopDemo);

    // Initialize UI
    updateUI({ p1: 0, p2: 0 });
    if (!('serial' in navigator)) {
        el.serialStatus.textContent = 'Web Serial not supported — use Manual/Test Input';
        el.manualPanel.open = true;
    }
})();


