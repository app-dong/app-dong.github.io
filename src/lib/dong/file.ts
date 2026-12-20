export async function imageFileToReceipt(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size > 15 * 1024 * 1024) {
    throw new Error("یک عکس JPG، PNG یا WebP تا ۱۵ مگابایت انتخاب کنید.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("این عکس خوانده نشد."));
      element.src = url;
    });
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    for (const target of [1400, 1000, 700]) {
      const scale = Math.min(1, target / longest);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("آماده‌سازی عکس ممکن نشد.");
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.78, 0.62, 0.45]) {
        const data = canvas.toDataURL("image/jpeg", quality);
        if (data.length <= 60_000 && /^data:image\/jpeg;base64,\/9j\//.test(data)) return data;
      }
    }
    throw new Error("عکس فیش را برش دهید یا عکس سبک‌تری انتخاب کنید.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
