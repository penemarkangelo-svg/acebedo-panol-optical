import { useRef, useState } from "react";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabaseClient";
import { normalizeOverlay, overlayUrl } from "../lib/arOverlay";
import TryOnModal from "./TryOnModal";

export default function ARAssetEditor({ productId, name, colors, onSaved, disabled }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const uploading = useRef(false);
  async function upload(color, file) {
    if (!file || uploading.current || disabled) return;
    uploading.current = true;
    setBusy(true); setMessage("");
    setSelectedFile({ colorId: color.id, name: file.name });
    const toastId = toast.loading(`Preparing ${file.name}…`);
    let path;
    let uploaded = false;
    let linked = false;
    try {
      if (!productId || !color.id) throw new Error("Save this product and color before uploading a 2D asset.");
      setMessage(`Preparing ${file.name}…`);
      const blob = await normalizeOverlay(file);
      path = `${productId}/ar/${color.id}/${crypto.randomUUID()}.png`;
      setMessage(`Uploading ${file.name}…`);
      const { error: uploadError } = await supabase.storage.from("product-images").upload(path, blob, { contentType: "image/png", upsert: false });
      if (uploadError) throw uploadError;
      uploaded = true;
      setMessage(`Saving the 2D asset for ${color.color_name}…`);
      const { data, error } = await supabase.from("product_colors").update({ ar_overlay_path: path }).eq("product_id", productId).eq("id", color.id).select("id, ar_overlay_path").single();
      if (error) throw error;
      linked = true;
      onSaved(color.id, data.ar_overlay_path);
      const savedMessage = `${color.color_name} 2D asset saved.`;
      setMessage(savedMessage);
      toast.success(savedMessage, { id: toastId });
    } catch (error) {
      const errorMessage = error.message || "Could not save the 2D asset. Please try again.";
      setMessage(errorMessage);
      toast.error(errorMessage, { id: toastId });
      // Cleanup must not hide the original upload or link error.
      if (uploaded && !linked) {
        try {
          await supabase.storage.from("product-images").remove([path]);
        } catch {
          // The previous linked asset is still available.
        }
      }
    } finally { uploading.current = false; setBusy(false); }
  }
  return <section className="border-t border-[#e2ded6] pt-5">
    <h3 className="text-sm font-semibold">AR try-on assets</h3>
    <p className="my-2 text-xs text-[#625f58]">Upload a straight-on transparent PNG with clear lens openings, up to 10 MB and 4096 pixels per side. Upload saves immediately for this color. Save new colors first.</p>
    <fieldset disabled={disabled || busy} className="grid gap-3">
      {colors.map((color, index) => <div key={color.id || index} className="rounded border border-[#d8d4ca] p-3">
        <strong className="text-sm">{color.color_name || "Unnamed color"}</strong>
        {color.ar_overlay_path && <img className="my-2 h-28 w-full object-contain bg-[#eee]" src={overlayUrl(color.ar_overlay_path)} alt={`${color.color_name} AR asset`} />}
        {color.id ? <div className="mt-2 flex flex-wrap items-center gap-3"><input aria-label={`Upload ${color.color_name} AR PNG`} type="file" accept="image/png,.png" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void upload(color, file); }} /><button type="button" disabled={!color.ar_overlay_path} onClick={() => setPreview(color)} className="border px-3 py-2 text-xs disabled:opacity-40">AR preview</button></div> : <p className="text-xs">Save this color before uploading.</p>}
        {selectedFile?.colorId === color.id && <p role="status" className="mt-2 break-words text-sm text-[#625f58]">{selectedFile.name} — {message}</p>}
      </div>)}
    </fieldset>
    {preview && <TryOnModal product={{ id: productId, name, product_colors: colors }} selectedColor={preview} onClose={() => setPreview(null)} previewOnly />}
  </section>;
}
