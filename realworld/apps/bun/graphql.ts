import { createSchema, createYoga } from "graphql-yoga";
import type { SQL } from "bun";

export function createGraphqlYoga(sql: SQL) {
  const schema = createSchema({
    typeDefs: `
      type Link { code: String!, url: String!, stats: LinkStats }
      type LinkStats { clicks: Int!, updatedAt: Int!, link: Link }
      type Query { link(code: String!): Link }
    `,
    resolvers: {
      Query: {
        link: async (_: unknown, { code }: { code: string }) => {
          const rows = await sql`SELECT id, code, url FROM links WHERE code = ${code}`;
          return rows[0] ?? null;
        },
      },
      Link: {
        stats: async (parent: any) => {
          const rows = await sql`SELECT clicks::int AS clicks, updated_at::int AS "updatedAt" FROM link_stats WHERE link_id = ${parent.id}`;
          if (!rows.length) return null;
          return { clicks: Number(rows[0].clicks), updatedAt: Number(rows[0].updatedAt), link: parent };
        },
      },
      LinkStats: {
        link: (parent: any) => parent.link,
      },
    },
  });
  return createYoga({ schema, graphqlEndpoint: "/graphql", logging: false });
}
