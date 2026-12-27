import '@fontsource-variable/hanken-grotesk/wght.css'
import './app.css'
import { mount } from 'svelte'
import App from './ui/App.svelte'

mount(App, { target: document.getElementById('app')! })
