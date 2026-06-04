"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

const Template = ({ children }: { children: ReactNode }) => (
  <motion.div
    animate={{ opacity: 1, y: 0 }}
    className="h-full"
    initial={{ opacity: 0, y: 10 }}
    transition={{ duration: 0.3, ease: "easeInOut" }}
  >
    {children}
  </motion.div>
);

export default Template;
