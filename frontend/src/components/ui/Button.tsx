import React from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  variant = "secondary",
  className = "",
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const variants: Record<ButtonVariant, string> = {
    primary: "btn btnPrimary",
    secondary: "btn",
    danger: "btn btnDanger",
    ghost: "btn btnGhost",
  };

  return (
    <button
      {...props}
      disabled={Boolean(disabled)}
      className={`${variants[variant]} ${className}`}
    />
  );
}

