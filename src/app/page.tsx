"use client";

import ScannerApp from "@/components/ScannerApp";
import { PrefsProvider } from "@/components/providers";

export default function Page() {
  return (
    <PrefsProvider>
      <ScannerApp />
    </PrefsProvider>
  );
}
