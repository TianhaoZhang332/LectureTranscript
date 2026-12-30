import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

// 演示版在浏览器里模拟后端和识别服务，不发任何请求。正式构建不含这段代码。
if (import.meta.env.MODE === 'demo') (await import('./demo')).installDemo()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
