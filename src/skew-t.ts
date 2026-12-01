/**
 * Skew t type 3 (Fernández and Steel), the ST3 of gamlss.dist.
 *
 * It is the distribution Villar and colleagues used to fit the INTERGROWTH-21st
 * newborn size standard. ν controls the skewness (ν = 1 makes it a symmetric t)
 * and τ is the degrees of freedom.
 */

import { normalQuantile } from './normal';
import { studentTCdf, studentTQuantile } from './student-t';

/** Distribution function of the skew t type 3. */
export function skewTCdf(q: number, mu: number, sigma: number, nu: number, tau: number): number {
    const nu2 = nu * nu;
    const cdf = q < mu
        ? 2 * studentTCdf((nu * (q - mu)) / sigma, tau)
        : 1 + 2 * nu2 * (studentTCdf((q - mu) / (sigma * nu), tau) - 0.5);
    return cdf / (1 + nu2);
}

/** Quantile of the skew t type 3. */
export function skewTQuantile(p: number, mu: number, sigma: number, nu: number, tau: number): number {
    const nu2 = nu * nu;
    return p < 1 / (1 + nu2)
        ? mu + (sigma / nu) * studentTQuantile((p * (1 + nu2)) / 2, tau, normalQuantile)
        : mu + sigma * nu * studentTQuantile((p * (1 + nu2) - 1) / (2 * nu2) + 0.5, tau, normalQuantile);
}
