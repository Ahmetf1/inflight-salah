export type Point = number[]
export const TOO_FAST_KMH: number
export const HIDDEN_STOP_MINUTES: number
export function km(lat1: number, lon1: number, lat2: number, lon2: number): number
export function lostMinutes(minutes: number, km: number): number
export function withoutSpikes(points: Point[], minutes: number): Point[]
export function problem(flight: { minutes: number; points: Point[] }): string
