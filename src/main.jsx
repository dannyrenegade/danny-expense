import { render } from 'preact';
import './styles.css';
import { App } from './app.jsx';
import { registerSW, requestPersistence } from './pwa.js';

render(<App />, document.getElementById('app'));
registerSW();
// Ask the browser to keep this app's storage even when the phone is low on space.
requestPersistence();
