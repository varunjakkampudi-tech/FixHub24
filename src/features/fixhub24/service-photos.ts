import ac from "@/assets/svc-ac.webp";
import electrician from "@/assets/svc-electrician.webp";
import plumbing from "@/assets/svc-plumbing.webp";
import appliance from "@/assets/svc-appliance.webp";
import acThumb from "@/assets/svc-ac-thumb.webp";
import electricianThumb from "@/assets/svc-electrician-thumb.webp";
import plumbingThumb from "@/assets/svc-plumbing-thumb.webp";
import applianceThumb from "@/assets/svc-appliance-thumb.webp";

/** Generated PREVIEW photos — never real FixHub24 professionals. */
const photos: Record<string, string> = {
  ac,
  electrician,
  plumbing,
  appliance,
  appliances: appliance,
};
export const servicePhoto = (id: string): string | undefined => photos[id];

/** 176px-wide variants for the 76px list thumbnails (full-size photos are
 * ~25x the bytes the thumbnail can display). */
const thumbs: Record<string, string> = {
  ac: acThumb,
  electrician: electricianThumb,
  plumbing: plumbingThumb,
  appliance: applianceThumb,
  appliances: applianceThumb,
};
export const servicePhotoThumb = (id: string): string | undefined => thumbs[id];
