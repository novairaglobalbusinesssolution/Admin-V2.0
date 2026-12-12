const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

const TOKEN_FILE = path.join(app.getPath('userData'), 'auth_tokens.enc');

function registerAuthIpcHandlers() {
  ipcMain.handle('auth:saveTokens', (_event, tokens) => {
    try {
      if (!tokens || (!tokens.accessToken && !tokens.refreshToken)) return false;
      const serialized = JSON.stringify({
        accessToken: tokens.accessToken || '',
        refreshToken: tokens.refreshToken || ''
      });
      if (!safeStorage.isEncryptionAvailable()) {
        console.warn('[Auth] safeStorage encryption unavailable; refusing plaintext disk write.');
        return false;
      }
      const encrypted = safeStorage.encryptString(serialized);
      fs.writeFileSync(TOKEN_FILE, encrypted);
      return true;
    } catch (err) {
      console.error('[Auth] Failed to save tokens:', err.message);
      return false;
    }
  });

  ipcMain.handle('auth:loadTokens', () => {
    try {
      if (!fs.existsSync(TOKEN_FILE) || !safeStorage.isEncryptionAvailable()) return null;
      const encrypted = fs.readFileSync(TOKEN_FILE);
      const decrypted = safeStorage.decryptString(encrypted);
      return JSON.parse(decrypted);
    } catch {
      return null;
    }
  });

  ipcMain.handle('auth:clearTokens', () => {
    try {
      if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
      return true;
    } catch {
      return false;
    }
  });
}

let mainWindow;

function startBackend() {
  try {
    const backendPath = path.join(__dirname, '../backend/index.js');
    console.log('Loading backend directly into Electron main process:', backendPath);
    // require it directly, no fork!
    const backendApp = require(backendPath);
    if (backendApp && typeof backendApp.listen === 'function') {
      const PORT = process.env.PORT || 5000;
      backendApp.listen(PORT, () => {
        console.log('Backend started on port ' + PORT + ' from Electron');
      }).on('error', (e) => {
        if (e.code === 'EADDRINUSE') {
          console.log('Port ' + PORT + ' is already in use, assuming backend is already running.');
        } else {
          console.error('Backend listen error:', e);
        }
      });
    }
    console.log('Backend loaded successfully.');
  } catch (err) {
    console.error('Failed to start backend:', err);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    },
    autoHideMenuBar: true,
    title: "NOVAIRA ADMIN",
    icon: path.join(__dirname, '../public/icon.ico')
  });

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerAuthIpcHandlers();
  startBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
