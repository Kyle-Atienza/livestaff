/** A short, friendly name for the device a student joined from, for the teacher's list of connected devices. */
export function deviceLabel(userAgent: string, touchPoints = 0): string {
  if (/iPad/.test(userAgent)) return 'iPad'
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone'
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? 'Android phone' : 'Android tablet'
  // iPadOS pretends to be a Mac; a Mac with a touch screen is an iPad.
  if (/Macintosh/.test(userAgent)) return touchPoints > 1 ? 'iPad' : 'Mac'
  if (/Windows/.test(userAgent)) return 'Windows PC'
  if (/CrOS/.test(userAgent)) return 'Chromebook'
  if (/Linux/.test(userAgent)) return 'Linux PC'
  return 'Device'
}
