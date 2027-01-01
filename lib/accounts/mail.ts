/** No email service is set up yet. While developing, the link is printed in the terminal that runs the site. */
export const mailReady = () => process.env.NODE_ENV !== "production";

export async function sendLink(to: string, about: string, link: string): Promise<void> {
  if (!mailReady()) throw new Error("No email service is set up.");
  console.log(`\n[mail] to ${to}: ${about}\n${link}\n`);
}
