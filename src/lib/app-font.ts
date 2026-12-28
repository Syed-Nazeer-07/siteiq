import { Schibsted_Grotesk } from "next/font/google";

/** The typeface for the signed-in screens. The public pages keep their own. */
export const appFont = Schibsted_Grotesk({ variable: "--font-app-face", subsets: ["latin"] });
