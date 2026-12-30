import { render } from 'preact'
import { App } from './app.tsx'
import './style.css'

render(<App />, document.getElementById('app')!)

// Ask the browser not to clear saved progress. It may say no; backups cover that.
navigator.storage?.persist?.().catch(() => {})
