// Isolated emulator fixture: real React routes, providers, Firestore SDK and
// service code; only login is replaced by an emulator-only mock identity.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {LibraryRoutes} from '../../src/App.jsx';
import {ToastProvider} from '../../src/context/ToastContext.jsx';
import '../../src/index.css';
import '../../src/modern.css';
import '../../src/responsive.css';
import '../../src/book-cards.css';
import '../../src/pwa/pwa.css';
createRoot(document.getElementById('root')).render(<BrowserRouter><ToastProvider><LibraryRoutes/></ToastProvider></BrowserRouter>);
