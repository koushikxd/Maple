"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

const AppTemplate = ({ children }: { children: ReactNode }) => (
  <motion.div
    animate={{ opacity: 1, y: 0 }}
    className="h-full"
    initial={{ opacity: 0, y: 10 }}
    transition={{ duration: 0.3, ease: "easeInOut" }}
  >
    {children}
  </motion.div>
);

export default AppTemplate;
