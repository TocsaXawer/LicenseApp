const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const http = require('http');

// JAVÍTÁS: Localhost (127.0.0.1) használata az ellenőrzéshez, mert a Flask a 127.0.0.1:8000-en is figyel
const API_HOST = '10.0.0.1'; 
const API_PORT = 8000;

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: "LicenseManager",
    autoHideMenuBar: true,
    backgroundColor: '#111827',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    show: false
  });

  checkServer(win);
}

function checkServer(win) {
  const options = {
    hostname: API_HOST,
    port: API_PORT,
    path: '/api/check_auth',
    method: 'GET',
    timeout: 2000
  };

  const req = http.request(options, (res) => {
    // Ha válaszol (akár 401-gyel is), a szerver él
    console.log(`Szerver OK: ${res.statusCode} a ${API_HOST}:${API_PORT} címen.`);
    win.loadFile('login.html'); 
    win.show();
  });

  req.on('error', (e) => {
    console.error(`Szerver hiba (ping): ${e.message}`);
    dialog.showMessageBox(win, {
      type: 'error',
      title: 'Kapcsolódási Hiba',
      message: 'A Python Backend nem elérhető!',
      detail: `Ellenőrizd, hogy a Flask fut-e a 10.0.0.1:${API_PORT} címen.\n\nHiba: ${e.message}`,
      buttons: ['Újra', 'Kilépés']
    }).then((res) => {
      if (res.response === 0) checkServer(win);
      else app.quit();
    });
  });

  req.on('timeout', () => req.destroy());
  req.end();
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });