declare module "nodemailer/lib/addressparser" {
  type Parsed = { address?: string; name?: string; group?: Parsed[] };
  export default function addressparser(input: string, options?: { flatten?: boolean }): Parsed[];
}
