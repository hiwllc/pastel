export function getGreeting(hour: number): string {
  if (hour < 12) {
    return 'Bom Dia'
  }

  if (hour < 18) {
    return 'Boa Tarde'
  }

  return 'Boa Noite'
}
