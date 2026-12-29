function formatDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDefaultDates(): { checkIn: string; checkOut: string } {
  const today = new Date();
  const checkInDate = new Date(today);
  checkInDate.setDate(today.getDate() + 1);
  const checkOutDate = new Date(today);
  checkOutDate.setDate(today.getDate() + 4);
  return {
    checkIn: formatDateInput(checkInDate),
    checkOut: formatDateInput(checkOutDate),
  };
}

export function calculateNights(checkIn: string, checkOut: string): number | null {
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    return null;
  }
  const ms = Date.parse(checkOut) - Date.parse(checkIn);
  const nights = Math.round(ms / (1000 * 60 * 60 * 24));
  return Number.isFinite(nights) && nights > 0 ? nights : null;
}
