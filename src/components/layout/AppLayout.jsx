import React from "react";
import { Outlet } from "react-router-dom";
import Navbar from "./Navbar";
import MobileBottomNav from "./MobileBottomNav";
import GlobalSearchV51 from "@/components/search/GlobalSearchV51";
import AutoCardWorker from "@/components/cards/AutoCardWorker";

export default function AppLayout() {
  return (
    <div className="min-h-screen bg-background safe-area-inset-top">
      <Navbar />
      <main className="pt-16 pb-20 md:pb-0">
        <Outlet />
        <AutoCardWorker />
      </main>
      <MobileBottomNav />
      <GlobalSearchV51 />
    </div>
  );
}