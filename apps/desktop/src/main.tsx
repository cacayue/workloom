import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "./api/query-client.ts";
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import './index.css'
import App from './App.tsx'

const client = createQueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}><App /></QueryClientProvider>
  </StrictMode>,
)
