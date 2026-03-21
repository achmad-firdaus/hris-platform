import { Toast } from "./toastTypes";

export type ToastApi = {
  push: (t: Omit<Toast, "id"> & { id?: string }) => void;
};

