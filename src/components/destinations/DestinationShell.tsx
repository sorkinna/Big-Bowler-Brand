"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { environmentCameraSettings } from "@/config/environment";
import styles from "./DestinationShell.module.css";

type Props = { terminal?: boolean; title: string; onBack: () => void; children: ReactNode };

export default function DestinationShell({ terminal, title, onBack, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();

  function leave() {
    if (dialog.current?.querySelector("[data-pending]")) return;
    if (dialog.current?.querySelector("[data-unsaved]") && !confirm("Leave without saving changes?")) return;
    onBack();
  }

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <motion.dialog
      ref={dialog}
      className={styles.shell}
      data-terminal={terminal || undefined}
      aria-labelledby="destination-title"
      onCancel={event => {
        event.preventDefault();
        leave();
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : environmentCameraSettings.destinationDuration }}
    >
      <div className={styles.content}>
        <header className={styles.header}>
          <button type="button" onClick={leave}>
            <ArrowLeft size={17} aria-hidden /> Back to alley
          </button>
          <span>Big Bowler Brand</span>
        </header>
        <h1 id="destination-title">{title}</h1>
        {children}
      </div>
    </motion.dialog>
  );
}
