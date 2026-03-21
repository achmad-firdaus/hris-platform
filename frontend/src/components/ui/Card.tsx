import React from "react";
import { motion } from "framer-motion";

export function Card({
  title,
  subtitle,
  right,
  children,
}: {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const MotionDiv = motion.div;

  return (
    <MotionDiv
      className="card"
      whileHover={{ y: -2, boxShadow: "0 14px 44px rgba(15,23,42,0.12)" }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
    >
      {(title || right) && (
        <div className="cardHeader">
          <div>
            {title ? <h2 className="cardTitle">{title}</h2> : null}
            {subtitle ? <div className="cardSub">{subtitle}</div> : null}
          </div>
          {right ? <div>{right}</div> : null}
        </div>
      )}
      {children}
    </MotionDiv>
  );
}

