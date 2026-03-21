import React from "react";

export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="tableWrap">
      <table>{children}</table>
    </div>
  );
}

