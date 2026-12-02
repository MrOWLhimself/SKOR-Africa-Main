import { Toaster as Sonner } from "sonner";

// Renders every toast() call made through the "sonner" package.
// SKOR brand style: lemon toasts with black text that stand out on the dark platform. Errors are deep red and warnings
// amber, so a failure never looks like a success.
const LEMON = "!bg-[linear-gradient(135deg,#E8FF6A_0%,#BFFE00_55%,#A6E600_100%)] !text-[#071008] !border-[#071008]/10";
const Toaster = (props) => (
  <Sonner
    theme="light"
    position="top-center"
    closeButton
    offset={16}
    gap={10}
    className="toaster group"
    toastOptions={{
      duration: 4000,
      classNames: {
        toast: `group toast ${LEMON} !rounded-2xl !px-4 !py-3.5 !gap-2.5 !shadow-[0_18px_40px_-12px_rgba(0,0,0,.75),0_0_0_1px_rgba(191,254,0,.35),0_0_32px_-4px_rgba(191,254,0,.45)] !font-sans`,
        title: "!text-[14px] !font-black !leading-snug !tracking-[-0.01em]",
        description: "!text-[12.5px] !font-semibold !opacity-75",
        icon: "!text-current",
        success: LEMON,
        info: LEMON,
        loading: LEMON,
        default: LEMON,
        error: "!bg-[linear-gradient(135deg,#FF5A67_0%,#E11D2E_60%,#B5121F_100%)] !text-white !border-white/15 !shadow-[0_18px_40px_-12px_rgba(0,0,0,.75),0_0_28px_-6px_rgba(225,29,46,.55)]",
        warning: "!bg-[linear-gradient(135deg,#FFD166_0%,#F5A524_100%)] !text-[#1A1200] !border-black/10",
        actionButton: "!rounded-lg !bg-[#071008] !px-3 !py-1.5 !text-[12px] !font-black !text-[#BFFE00]",
        cancelButton: "!rounded-lg !bg-black/10 !px-3 !py-1.5 !text-[12px] !font-bold !text-current",
        closeButton: "!left-auto !right-0 !top-0 !h-6 !w-6 !min-h-0 !translate-x-1/3 !-translate-y-1/3 !rounded-full !border-2 !border-[#BFFE00] !bg-[#071008] !p-0 !text-[#BFFE00] hover:!bg-black",
      },
    }}
    {...props}
  />
);

export { Toaster };
