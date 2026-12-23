const reservationKey = 'safe-root:area-reservation:yokohama'
const contactKey = 'safe-root:contact-phone'

export function readReservation() {
  try {
    return localStorage.getItem(reservationKey) === '1'
  } catch {
    return false
  }
}

export function writeReservation(reserved: boolean) {
  try {
    if (reserved) localStorage.setItem(reservationKey, '1')
    else localStorage.removeItem(reservationKey)
    return true
  } catch {
    return false
  }
}

export function normalizePhone(input: string) {
  const number = input.normalize('NFKC').replace(/[\s()-]/g, '')
  return /^\+?[0-9]{10,15}$/.test(number) ? number : ''
}

export function readContact() {
  try {
    return normalizePhone(localStorage.getItem(contactKey) ?? '')
  } catch {
    return ''
  }
}

export function writeContact(number: string) {
  try {
    if (number) localStorage.setItem(contactKey, number)
    else localStorage.removeItem(contactKey)
    return true
  } catch {
    return false
  }
}
