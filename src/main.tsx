import {createRoot} from 'react-dom/client';
import {installApiBaseInterceptor} from './lib/appRuntime';
import App from './App.tsx';
import './index.css';

installApiBaseInterceptor();

createRoot(document.getElementById('root')!).render(<App />);
