const ICON_DEFS = {
  arrowBack: {
    tone: 'sky',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M19 11H7.83l4.88-4.88c.39-.39.39-1.03 0-1.42a.996.996 0 0 0-1.41 0l-6.59 6.59a.996.996 0 0 0 0 1.41l6.59 6.59a.996.996 0 1 0 1.41-1.41L7.83 13H19c.55 0 1-.45 1-1s-.45-1-1-1z"/><circle cx="19" cy="12" r="1.4" fill="var(--ico-cyan)"/></svg>'
  },
  refresh: {
    tone: 'cyan',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-cyan)" d="M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/><circle cx="12" cy="12" r="2" fill="var(--ico-sky)"/></svg>'
  },
  logout: {
    tone: 'rose',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-orange)" d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5z"/><path fill="var(--ico-rose)" d="M4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"/></svg>'
  },
  search: {
    tone: 'sky',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/><circle cx="9.5" cy="9.5" r="2.2" fill="var(--ico-indigo)" opacity="0.45"/></svg>'
  },
  person: {
    tone: 'indigo',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="var(--ico-sky)"/><path fill="var(--ico-indigo)" d="M12 14c-2.67 0-8 1.34-8 4v1c0 .55.45 1 1 1h14c.55 0 1-.45 1-1v-1c0-2.66-5.33-4-8-4z"/></svg>'
  },
  lock: {
    tone: 'amber',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-9.1 0V6c0-1.71 1.39-3.1 3.1-3.1s3.1 1.39 3.1 3.1v2H8.9z"/><circle cx="12" cy="15" r="2.2" fill="var(--ico-orange)"/></svg>'
  },
  https: {
    tone: 'emerald',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="var(--ico-emerald)" stroke-width="1.9" stroke-linejoin="round" d="M12 2.4L5 5.4v5.8c0 4.6 3.1 8.8 7 10.4 3.9-1.6 7-5.8 7-10.4V5.4l-7-3z"/><path fill="none" stroke="var(--ico-teal)" stroke-width="1.6" stroke-linecap="round" d="M9.6 11.4V9.8a2.4 2.4 0 0 1 4.8 0v1.6"/><rect x="8.3" y="11.2" width="7.4" height="5.4" rx="1.2" fill="var(--ico-teal)" stroke="none"/></svg>'
  },
  eye: {
    tone: 'sky',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/><circle cx="12" cy="12" r="2.8" fill="var(--ico-indigo)"/></svg>'
  },
  eyeOff: {
    tone: 'violet',
    accent: 'rose',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7z"/><path fill="var(--ico-rose)" d="M2 4.27l2.28 2.28.46.46A11.804 11.804 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27z"/></svg>'
  },
  location: {
    tone: 'emerald',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-emerald)" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.8" fill="var(--ico-sky)"/></svg>'
  },
  locationOff: {
    tone: 'amber',
    accent: 'rose',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M12 6.5a2.5 2.5 0 0 1 2.45 2.96l2.63 2.63c.57-1.12.92-2.16.92-3.09 0-3.87-3.13-7-7-7-1.44 0-2.78.44-3.89 1.19l1.46 1.46C9.16 4.24 10.52 4 12 4z"/><path fill="var(--ico-rose)" d="M22.22 20.89L3.41 2.08 2 3.49l3.18 3.18C5.06 7.42 5 8.19 5 9c0 5.25 7 13 7 13s2.03-2.26 3.91-5.17l4.9 4.9 1.41-1.34z"/></svg>'
  },
  myLocation: {
    tone: 'sky',
    accent: 'emerald',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M20.94 11A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/><circle cx="12" cy="12" r="3.8" fill="var(--ico-emerald)"/></svg>'
  },
  build: {
    tone: 'sky',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z"/><circle cx="19" cy="19" r="1.8" fill="var(--ico-indigo)"/></svg>'
  },
  checkCircle: {
    tone: 'emerald',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="var(--ico-emerald)"/><path fill="none" stroke="var(--ico-teal)" stroke-width="1.5" d="M12 3a9 9 0 1 0 9 9"/><path fill="#ffffff" d="M10 17l-4.5-4.5 1.4-1.4L10 14.2l7.1-7.1 1.4 1.4z"/></svg>'
  },
  taskAlt: {
    tone: 'emerald',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-emerald)" d="M22 5.18L10.59 16.6l-4.24-4.24 1.41-1.41 2.83 2.83 10-10L22 5.18z"/><path fill="var(--ico-sky)" d="M19.79 10.22c.13.57.21 1.17.21 1.78 0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8c1.58 0 3.04.46 4.28 1.25l1.44-1.44A9.9 9.9 0 0 0 12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10c0-1.19-.22-2.33-.6-3.39l-1.61 1.61z"/></svg>'
  },
  warning: {
    tone: 'amber',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M1 21h22L12 2 1 21z"/><rect x="11" y="10" width="2" height="4.5" rx="0.8" fill="var(--ico-orange)"/><circle cx="12" cy="17.5" r="1.2" fill="var(--ico-orange)"/></svg>'
  },
  error: {
    tone: 'rose',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="var(--ico-rose)"/><path fill="var(--ico-orange)" d="M12 4a8 8 0 0 1 8 8" opacity="0.35"/><path fill="#ffffff" d="M16.6 15.2L13.4 12l3.2-3.2-1.4-1.4L12 10.6 8.8 7.4 7.4 8.8 10.6 12l-3.2 3.2 1.4 1.4 3.2-3.2 3.2 3.2z"/></svg>'
  },
  cancel: {
    tone: 'rose',
    accent: 'pink',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="9" fill="var(--ico-rose)"/><path fill="none" stroke="var(--ico-pink)" stroke-width="1.6" d="M6 6l12 12"/><path fill="#ffffff" d="M15.8 8.2L12 12l3.8 3.8-1.4 1.4L10.6 13.4 6.8 17.2 5.4 15.8 9.2 12 5.4 8.2 6.8 6.8l3.8 3.8 3.8-3.8z"/></svg>'
  },
  errorOutline: {
    tone: 'rose',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-rose)" d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z"/><path fill="var(--ico-amber)" d="M11 15h2v2h-2zm0-8h2v6h-2z"/></svg>'
  },
  attachFile: {
    tone: 'sky',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5a2.5 2.5 0 0 1 5 0v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5a2.5 2.5 0 0 0 5 0V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/><circle cx="17" cy="5" r="2" fill="var(--ico-teal)"/></svg>'
  },
  paperclip: {
    tone: 'indigo',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" d="M7.5 18A4.5 4.5 0 0 1 3 13.5V7a3.5 3.5 0 0 1 7 0v6.5a2 2 0 0 1-4 0V8h1.5v5.5a.5.5 0 0 0 1 0V7a2 2 0 0 0-4 0v6.5a3 3 0 0 0 6 0V6H12v7.5A4.5 4.5 0 0 1 7.5 18z"/><path fill="var(--ico-cyan)" d="M15 4h5v2h-5zm0 4h4v2h-4z"/></svg>'
  },
  camera: {
    tone: 'sky',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/><circle cx="12" cy="12" r="3.2" fill="var(--ico-cyan)"/></svg>'
  },
  gallery: {
    tone: 'emerald',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2z"/><path fill="var(--ico-emerald)" d="M8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>'
  },
  crop: {
    tone: 'violet',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8z"/><path fill="var(--ico-amber)" d="M7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z"/></svg>'
  },
  edit: {
    tone: 'amber',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z"/><path fill="var(--ico-orange)" d="M20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>'
  },
  qrScanner: {
    tone: 'indigo',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" d="M3 11h8V3H3v8zm2-6h4v4H5V5zm8-2v8h8V3h-8zm6 6h-4V5h4v4zM3 21h8v-8H3v8zm2-6h4v4H5v-4z"/><path fill="var(--ico-cyan)" d="M13 13h2v2h-2zm4 0h4v2h-4zm-4 4h2v4h-2zm4 2h4v2h-4z"/></svg>'
  },
  map: {
    tone: 'teal',
    accent: 'emerald',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-teal)" d="M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5z"/><path fill="var(--ico-emerald)" d="M15 19l-6-2.11V5l6 2.11V19z"/></svg>'
  },
  phone: {
    tone: 'emerald',
    accent: 'lime',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-emerald)" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/><circle cx="17.5" cy="6.5" r="2.5" fill="var(--ico-lime)"/></svg>'
  },
  history: {
    tone: 'violet',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18z"/><path fill="var(--ico-violet)" d="M12 8v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/></svg>'
  },
  chevronDown: {
    tone: 'sky',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z"/><path fill="var(--ico-indigo)" d="M9 7l3 3 3-3z" opacity="0.5"/></svg>'
  },
  chevronUp: {
    tone: 'indigo',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z"/><path fill="var(--ico-sky)" d="M9 17l3-3 3 3z" opacity="0.5"/></svg>'
  },
  save: {
    tone: 'emerald',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z"/><rect x="5" y="5" width="10" height="4" fill="var(--ico-emerald)"/></svg>'
  },
  close: {
    tone: 'rose',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-rose)" d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/><circle cx="12" cy="12" r="1.4" fill="var(--ico-amber)"/></svg>'
  },
  info: {
    tone: 'sky',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="var(--ico-sky)" stroke-width="2.1"/><line x1="12" y1="11.4" x2="12" y2="16.8" stroke="var(--ico-cyan)" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="7.4" r="1.35" fill="var(--ico-cyan)" stroke="none"/></svg>'
  },
  vpn: {
    tone: 'amber',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M12.65 10A5.99 5.99 0 0 0 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6a5.99 5.99 0 0 0 5.65-4H17v4h4v-4h2v-4H12.65z"/><circle cx="7" cy="12" r="2" fill="var(--ico-indigo)"/></svg>'
  },
  copy: {
    tone: 'cyan',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1z"/><path fill="var(--ico-cyan)" d="M19 5H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>'
  },
  schedule: {
    tone: 'amber',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z"/><path fill="var(--ico-amber)" d="M12.5 7H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>'
  },
  cloudUpload: {
    tone: 'sky',
    accent: 'emerald',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/><path fill="var(--ico-emerald)" d="M14 13v4h-4v-4H7l5-5 5 5h-3z"/></svg>'
  },
  autoFix: {
    tone: 'violet',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M7.5 5.6L10 7 8.6 4.5 10 2 7.5 3.4 5 2l1.4 2.5L5 7zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5z"/><path fill="var(--ico-violet)" d="M14.37 7.29a.996.996 0 0 0-1.41 0L1.29 18.96a.996.996 0 0 0 0 1.41l2.34 2.34c.39.39 1.02.39 1.41 0L16.7 11.05a.996.996 0 0 0 0-1.41l-2.33-2.35z"/></svg>'
  },
  swapHoriz: {
    tone: 'teal',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-teal)" d="M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3z"/><path fill="var(--ico-sky)" d="M21 9l-3.99-4v3H10v2h7.01v3L21 9z"/></svg>'
  },
  description: {
    tone: 'sky',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z"/><path fill="var(--ico-indigo)" d="M8 16h8v-2H8v2zm0-4h8v-2H8v2z"/></svg>'
  },
  docAlert: {
    tone: 'amber',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z"/><path fill="var(--ico-orange)" d="M11 11h2v5h-2zm0 6h2v2h-2z"/></svg>'
  },
  visibility: {
    tone: 'indigo',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" d="M12 5C7.2 5 3.1 7.9 1.3 12c1.8 4.1 5.9 7 10.7 7s8.9-2.9 10.7-7C20.9 7.9 16.8 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9z"/><circle cx="12" cy="12" r="2.2" fill="var(--ico-teal)"/></svg>'
  },
  archive: {
    tone: 'violet',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M20.54 5.23l-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM5.12 5l.81-1h12l.94 1H5.12z"/><path fill="var(--ico-teal)" d="M12 17.5L6.5 12H10v-2h4v2h3.5L12 17.5z"/></svg>'
  },
  factCheck: {
    tone: 'emerald',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM10 17H5v-2h5v2zm0-4H5v-2h5v2zm0-4H5V7h5v2z"/><path fill="var(--ico-emerald)" d="M14.82 15L12 12.16l1.41-1.41 1.41 1.42L17.99 9l1.42 1.42L14.82 15z"/></svg>'
  },
  speed: {
    tone: 'cyan',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-cyan)" d="M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44z"/><path fill="var(--ico-amber)" d="M10.59 15.41a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z"/></svg>'
  },
  inventory: {
    tone: 'orange',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-orange)" d="M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2zm0 5H4V4h16v3z"/><path fill="var(--ico-amber)" d="M9 12h6v2H9z"/></svg>'
  },
  chat: {
    tone: 'sky',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z"/><path fill="var(--ico-cyan)" d="M7 8h10v2H7zm0 3h7v2H7z"/></svg>'
  },
  telegram: {
    tone: 'sky',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M21.4 3.6a1 1 0 0 0-1.02-.17L2.8 10.6a1 1 0 0 0 .06 1.88l4.74 1.62 1.84 5.52a1 1 0 0 0 1.72.32l2.62-3.04 4.74 3.44a1 1 0 0 0 1.56-.59l2.58-15.1a1 1 0 0 0-.26-.85z"/><path fill="var(--ico-cyan)" d="M18.4 6.8L8.9 13.7l.7 4.4 1.9-3.1 6.9-8.2z"/></svg>'
  },
  max: {
    tone: 'violet',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M12 2.5C6.75 2.5 2.5 6.45 2.5 11.4c0 2.15.82 4.12 2.18 5.66L3.6 21.2a.75.75 0 0 0 .97.9l4.4-1.58c.96.28 1.98.43 3.03.43 5.25 0 9.5-3.95 9.5-8.95S17.25 2.5 12 2.5z"/><path fill="var(--ico-indigo)" d="M12 5.4a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4z" opacity="0.32"/><path fill="#ffffff" d="M12 6.8l1.35 3.15 3.15 1.35-3.15 1.35L12 15.8l-1.35-3.15L7.5 11.3l3.15-1.35L12 6.8z"/></svg>'
  },
  terminal: {
    tone: 'violet',
    accent: 'lime',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M20 4H4c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8h16v10z"/><path fill="var(--ico-lime)" d="M12 15h6v2h-6zm-4.5 2L6.09 15.59 8.67 13l-2.59-2.59L7.5 9l4 4-4 4z"/></svg>'
  },
  download: {
    tone: 'emerald',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-emerald)" d="M19 9h-4V3H9v6H5l7 7 7-7z"/><path fill="var(--ico-sky)" d="M5 18v2h14v-2H5z"/></svg>'
  },
  notificationsOff: {
    tone: 'amber',
    accent: 'rose',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-rose)" d="M20 18.69L7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03z"/><path fill="var(--ico-amber)" d="M12 22c1.11 0 2-.89 2-2h-4c0 1.11.89 2 2 2zm6-7.32V11c0-3.08-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12l7.92 7.88z"/></svg>'
  },
  palette: {
    tone: 'pink',
    accent: 'violet',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8z"/><circle cx="7.5" cy="11.5" r="1.4" fill="var(--ico-rose)"/><circle cx="10" cy="7.5" r="1.4" fill="var(--ico-amber)"/><circle cx="14.5" cy="7.5" r="1.4" fill="var(--ico-emerald)"/><circle cx="17" cy="11.5" r="1.4" fill="var(--ico-pink)"/></svg>'
  },
  settings: {
    tone: 'indigo',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" fill-rule="evenodd" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.44.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.57 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.03-1.58zM12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8z"/><circle cx="12" cy="12" r="4" fill="none" stroke="var(--ico-cyan)" stroke-width="1.5"/></svg>'
  },
  users: {
    tone: 'indigo',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3.5" fill="var(--ico-sky)"/><path fill="var(--ico-indigo)" d="M9 13.5c-3 0-6.5 1.5-6.5 4.2V19c0 .55.45 1 1 1h11c.55 0 1-.45 1-1v-1.3c0-2.7-3.5-4.2-6.5-4.2z"/><circle cx="16.5" cy="9.5" r="2.6" fill="var(--ico-cyan)"/><path fill="var(--ico-teal)" d="M16.5 13.8c1.9 0 4.5 1.1 4.5 3.3V18.5c0 .41-.34.75-.75.75H16.8v-1.55c0-1.45-.68-2.66-1.72-3.53.45-.23.94-.37 1.42-.37z"/></svg>'
  },
  chart: {
    tone: 'violet',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="12" width="4" height="8" rx="1.2" fill="var(--ico-sky)"/><rect x="10" y="7" width="4" height="13" rx="1.2" fill="var(--ico-violet)"/><rect x="17" y="4" width="4" height="16" rx="1.2" fill="var(--ico-cyan)"/><path fill="var(--ico-amber)" d="M4.2 9.4l5.4-4.2 3.8 2.4 5.8-4.7 1.2 1.5-6.8 5.5-3.8-2.4-4.4 3.4z"/></svg>'
  },
  logs: {
    tone: 'violet',
    accent: 'lime',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-violet)" d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"/><rect x="5" y="7" width="14" height="12" rx="1.2" fill="var(--ico-indigo)" opacity="0.35"/><path fill="var(--ico-lime)" d="M7.2 15.8l3.2-3.2-3.2-3.2 1.4-1.4 4.6 4.6-4.6 4.6z"/><rect x="12.5" y="15" width="5" height="2" rx="0.8" fill="var(--ico-cyan)"/></svg>'
  },
  work: {
    tone: 'sky',
    accent: 'indigo',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M22.2 18.6l-8.6-8.6c.8-2.2.3-4.8-1.5-6.6-1.9-1.9-4.7-2.3-7-1.2l4 4-3 3-4-4c-1.1 2.3-.7 5.1 1.2 7 1.8 1.8 4.4 2.3 6.6 1.5l8.6 8.6c.5.5 1.3.5 1.8 0l1.9-1.9c.5-.5.5-1.3 0-1.8z"/><circle cx="18.6" cy="18.6" r="1.8" fill="var(--ico-indigo)"/></svg>'
  },
  completed: {
    tone: 'emerald',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="var(--ico-emerald)"/><path fill="var(--ico-teal)" d="M12 3h4a5 5 0 0 1 5 5v4h-3V8a2 2 0 0 0-2-2h-4V3z" opacity="0.45"/><path fill="#ffffff" d="M10.2 16.4l-4-4 1.5-1.5 2.5 2.5 6.3-6.3 1.5 1.5z"/></svg>'
  },
  pending: {
    tone: 'amber',
    accent: 'orange',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-amber)" d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-1 7V3.5L18.5 9H13z"/><rect x="11" y="11" width="2" height="4.5" rx="0.8" fill="var(--ico-orange)"/><circle cx="12" cy="17.5" r="1.2" fill="var(--ico-orange)"/></svg>'
  },
  observer: {
    tone: 'indigo',
    accent: 'teal',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-indigo)" d="M12 5C7.2 5 3.1 7.9 1.3 12c1.8 4.1 5.9 7 10.7 7s8.9-2.9 10.7-7C20.9 7.9 16.8 5 12 5zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/><circle cx="12" cy="12" r="2.3" fill="var(--ico-teal)"/></svg>'
  },
  overdue: {
    tone: 'rose',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-rose)" d="M1.5 20.5h21L12 2.5 1.5 20.5z"/><path fill="var(--ico-amber)" d="M12 2.5l10.5 18H12V2.5z" opacity="0.25"/><rect x="11" y="9.5" width="2" height="5" rx="0.9" fill="#ffffff"/><circle cx="12" cy="17.2" r="1.25" fill="#ffffff"/></svg>'
  },
  roleSwitch: {
    tone: 'teal',
    accent: 'sky',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="var(--ico-sky)" d="M16 17.01V10h-2v7.01h-3L15 21l4-3.99h-3z"/><path fill="var(--ico-teal)" d="M9 3L5 6.99h3V14h2V6.99h3L9 3z"/></svg>'
  },
  calendar: {
    tone: 'sky',
    accent: 'amber',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="3" fill="var(--ico-sky)"/><rect x="3" y="4" width="18" height="5" rx="2" fill="var(--ico-indigo)"/><rect x="7" y="2" width="2" height="4" rx="1" fill="var(--ico-amber)"/><rect x="15" y="2" width="2" height="4" rx="1" fill="var(--ico-amber)"/><rect x="6.5" y="11.5" width="3" height="3" rx="0.8" fill="#ffffff"/><rect x="10.5" y="11.5" width="3" height="3" rx="0.8" fill="var(--ico-amber)"/><rect x="14.5" y="11.5" width="3" height="3" rx="0.8" fill="#ffffff"/><rect x="6.5" y="15.5" width="3" height="3" rx="0.8" fill="#ffffff"/></svg>'
  },
  keyboard: {
    tone: 'indigo',
    accent: 'cyan',
    body: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3" fill="var(--ico-indigo)"/><rect x="4.5" y="8" width="2.5" height="2.2" rx="0.6" fill="var(--ico-cyan)"/><rect x="8" y="8" width="2.5" height="2.2" rx="0.6" fill="#ffffff"/><rect x="11.5" y="8" width="2.5" height="2.2" rx="0.6" fill="#ffffff"/><rect x="15" y="8" width="2.5" height="2.2" rx="0.6" fill="var(--ico-cyan)"/><rect x="5" y="11.5" width="3" height="2.2" rx="0.6" fill="#ffffff"/><rect x="9" y="11.5" width="3" height="2.2" rx="0.6" fill="#ffffff"/><rect x="13" y="11.5" width="3" height="2.2" rx="0.6" fill="#ffffff"/><rect x="7" y="15" width="10" height="2" rx="0.8" fill="var(--ico-cyan)"/></svg>'
  }
};

export const HYPERION_16_ICONS = [
  'users',
  'map',
  'chart',
  'history',
  'logs',
  'work',
  'completed',
  'pending',
  'observer',
  'archive',
  'overdue',
  'settings',
  'refresh',
  'logout',
  'roleSwitch',
  'calendar'
];

export const STORM_ICON_PACKS = [
  { id: 'minimal', label: 'Минимал' },
  { id: 'studio_3d', label: 'Объём 3D', default: true },
  { id: 'neo_enamel', label: 'Нео-эмаль' },
  { id: 'vector_ink', label: 'Вектор' },
  { id: 'duotone_pro', label: 'Дуотон Про' }
];

let _activeIconPack = 'studio_3d';

export function setActiveIconPack(packId) {
  if (STORM_ICON_PACKS.some((p) => p.id === packId)) {
    _activeIconPack = packId;
  } else {
    _activeIconPack = 'studio_3d';
  }
  return _activeIconPack;
}

export function getActiveIconPack() {
  try {
    if (typeof document !== 'undefined') {
      const attr = document.documentElement?.getAttribute('data-icon-pack') || document.body?.getAttribute('data-icon-pack');
      if (attr && STORM_ICON_PACKS.some((p) => p.id === attr)) {
        return attr;
      }
    }
  } catch {
    // Ignore
  }
  return _activeIconPack;
}

export function svgIcon(name, size = 18, className = '', packOverride = '') {
  const pack = STORM_ICON_PACKS.some((p) => p.id === packOverride) ? packOverride : getActiveIconPack();
  const packCls = `ico-pack-${pack}`;
  const def = ICON_DEFS[name];
  if (!def) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" data-icon-pack="${pack}" class="svg-ico ${packCls} ${className}"><circle cx="12" cy="12" r="8" fill="var(--ico-sky)"/></svg>`;
  }
  let svg = def.body.replace(
    '<svg viewBox="0 0 24 24" aria-hidden="true">',
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" data-icon-pack="${pack}" class="svg-ico ico-${def.tone} ${packCls} ${className}" style="color:var(--ico-${def.tone}, var(--ico-sky));">`
  );
  if (pack === 'vector_ink') {
    svg = svg.replace('<svg ', '<svg stroke="var(--text-primary, currentColor)" stroke-width="0.55" stroke-linejoin="round" ');
  } else if (pack === 'neo_enamel') {
    svg = svg.replace('<svg ', '<svg stroke="var(--ico-' + def.accent + ')" stroke-width="0.45" ');
  }
  return svg;
}

export function hyperionIconWell(name, size = 16, className = '', packOverride = '') {
  const def = ICON_DEFS[name];
  const tone = def?.tone || 'sky';
  return `<span class="hyp-ico-well tone-${tone} ${className}" style="--well-ico:var(--ico-${tone}, var(--ico-sky));">${svgIcon(name, size, '', packOverride)}</span>`;
}

export function shieldBadgeSvg(size = 30) {
  return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true" class="ico-emerald">
    <path d="M20 2.4L36 8.8V20.8C36 30.4 28.8 36 20 38.4C11.2 36 4 30.4 4 20.8V8.8L20 2.4Z" fill="var(--ico-emerald)"/>
    <path d="M20 5.2L33.2 10.8V20.8C33.2 28.8 27.2 33.6 20 35.6C12.8 33.6 6.8 28.8 6.8 20.8V10.8L20 5.2Z" fill="var(--ico-teal)"/>
    <path d="M13.6 21.2L18.4 26L27.6 15.6" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export function loginWaveRibbonSvg() {
  const strands = Array.from({ length: 8 }, (_, strand) => {
    const dy = strand * 11;
    const alpha = (0.09 + (strand % 3) * 0.03).toFixed(2);
    const y0 = 300 + dy;
    const c1 = 248 + dy - strand * 2;
    const c2 = 342 + dy + strand * 2;
    const yEnd = 335 + dy;
    return `<path d="M0 ${y0} C 110 ${c1}, 270 ${c2}, 400 ${yEnd}" fill="none" stroke="var(--ico-cyan)" stroke-opacity="${alpha}" stroke-width="1.6" stroke-linecap="round"/>`;
  }).join('');
  return `<svg class="login-wave-svg" viewBox="0 0 400 760" preserveAspectRatio="none" aria-hidden="true">
    <rect width="400" height="760" fill="var(--ico-sky)" fill-opacity="0.06"/>
    ${strands}
  </svg>`;
}

export function headerWaveRibbonSvg() {
  const strands = Array.from({ length: 5 }, (_, strand) => {
    const y0 = 52 + strand * 7;
    const c1 = 36 + strand * 6;
    const c2 = 72 + strand * 5;
    const yEnd = 46 + strand * 7;
    return `<path d="M0 ${y0} C 120 ${c1}, 270 ${c2}, 400 ${yEnd}" fill="none" stroke="var(--ico-cyan)" stroke-opacity="0.16" stroke-width="1.4" stroke-linecap="round"/>`;
  }).join('');
  return `<svg class="header-wave-svg" viewBox="0 0 400 90" preserveAspectRatio="none" aria-hidden="true">
    <rect width="400" height="90" fill="var(--ico-sky)" fill-opacity="0.02"/>
    ${strands}
  </svg>`;
}
