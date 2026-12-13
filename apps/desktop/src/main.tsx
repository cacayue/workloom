import { MotionProvider } from "@/components/ui/motion";
import { DesktopWindow } from "@/components/workbench/desktop-frame";
import { initializeLocale } from "@/i18n/start";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/api/query-client.ts";
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/globals.css'
import { RouterProvider } from '@tanstack/react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { router } from '@/router'

const client = createQueryClient();

await initializeLocale();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionProvider><QueryClientProvider client={client}><TooltipProvider>
      <DesktopWindow><RouterProvider router={router} /></DesktopWindow>
    </TooltipProvider></QueryClientProvider></MotionProvider>
  </StrictMode>,
)
