// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { MAX_PHOTO_INPUT_BYTES, readAndResizePhoto, toPhotoDataUrl } from "./photo";

describe("toPhotoDataUrl", () => {
  it("returns null for empty, whitespace, or malformed values", () => {
    expect(toPhotoDataUrl(undefined)).toBeNull();
    expect(toPhotoDataUrl(null)).toBeNull();
    expect(toPhotoDataUrl("")).toBeNull();
    expect(toPhotoDataUrl("   ")).toBeNull();
    expect(toPhotoDataUrl("not!valid@base64#")).toBeNull();
  });

  it("preserves full data URLs without double-prefixing", () => {
    const url = "data:image/png;base64,iVBORw0KGgo=";
    expect(toPhotoDataUrl(url)).toBe(url);
  });

  it("wraps bare base64 in a JPEG data URL", () => {
    expect(toPhotoDataUrl("QUFBQQ==")).toBe("data:image/jpeg;base64,QUFBQQ==");
  });
});

describe("readAndResizePhoto", () => {
  it("rejects non-image files", async () => {
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    await expect(readAndResizePhoto(file)).resolves.toEqual({
      errorKey: "admin.participants.errors.invalidImageType",
    });
  });

  it("rejects images larger than the input size limit", async () => {
    const oversized = new Uint8Array(MAX_PHOTO_INPUT_BYTES + 1);
    const file = new File([oversized], "huge.jpg", { type: "image/jpeg" });
    await expect(readAndResizePhoto(file)).resolves.toEqual({
      errorKey: "admin.participants.errors.imageTooLarge",
    });
  });

  it("returns bare base64 for a valid small image when canvas is unavailable", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const file = new File([bytes], "small.jpg", { type: "image/jpeg" });
    const result = await readAndResizePhoto(file);
    expect("photo" in result).toBe(true);
    if ("photo" in result) {
      expect(result.photo).toBe("/9j/2Q==");
      expect(result.photo).not.toContain("data:");
    }
  });
});
