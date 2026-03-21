"use client";

import { useEffect } from "react";
import { applyUserPreferences, readUserPreferences } from "@/lib/userPreferences";

export function PreferenceBoot() {
  useEffect(() => {
    applyUserPreferences(readUserPreferences());
  }, []);

  return null;
}

