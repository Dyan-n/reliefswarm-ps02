import type { Shelter, CommodityBundle } from '../types.js';

/**
 * Sphere Handbook minimum daily humanitarian standards:
 * - Water: 15 L per person per day
 * - Food: 1 daily ration (~2,100 kcal) per person per day
 */
export const SPHERE_WATER_LITERS_PER_PERSON_DAY = 15;
export const SPHERE_FOOD_KCAL_RATIONS_PER_PERSON_DAY = 1;

/**
 * Holguín-Veras et al. (2013) convex exponential deprivation cost:
 * γ(δ) = weight * (exp(phi + b * δ) - exp(phi)), scaled by SVI and population urgency.
 * Ensures remote isolated populations are never starved in favor of cheap urban routes.
 */
export function computeDeprivationCost(
  deprivationHours: number,
  population: number,
  sviWeight: number,
  hasMedicalColdNeed: boolean
): number {
  const safeHours = Math.max(0, Math.min(deprivationHours, 72));
  const phi = 0.25;
  const growthSlope = hasMedicalColdNeed ? 0.34 : 0.26;
  const perPersonCost = Math.exp(phi + growthSlope * safeHours) - Math.exp(phi);
  return Math.round(perPersonCost * Math.sqrt(Math.max(1, population)) * sviWeight);
}

/**
 * Computes Sphere daily survival target bundle for a shelter population.
 */
export function computeSphereDailyTarget(population: number, medicalNeeds: number): CommodityBundle {
  return {
    waterLiters: population * SPHERE_WATER_LITERS_PER_PERSON_DAY,
    foodKcalUnits: population * SPHERE_FOOD_KCAL_RATIONS_PER_PERSON_DAY,
    medicalColdKits: medicalNeeds,
    shelterFuelKits: Math.ceil(population / 15),
  };
}

/**
 * Ranks shelters by marginal social deprivation savings per unit delay.
 */
export function scoreShelterUrgency(shelter: Shelter): number {
  const hasMedical = shelter.unmetDemand.medicalColdKits > 0;
  return computeDeprivationCost(
    shelter.deprivationHours,
    shelter.population,
    shelter.sviWeight,
    hasMedical
  );
}
