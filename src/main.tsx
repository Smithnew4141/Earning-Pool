import {createRoot} from 'react-dom/client';
import {installApiBaseInterceptor, isNativeAppRuntime} from './lib/appRuntime';
import App from './App.tsx';
import './index.css';

installApiBaseInterceptor();
if (isNativeAppRuntime()) {
  document.documentElement.classList.add('ep-native-apk');
}

createRoot(document.getElementById('root')!).render(<App />);
