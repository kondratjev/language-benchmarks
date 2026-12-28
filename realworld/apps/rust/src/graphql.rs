// GraphQL schema: Link { code, url, stats }, LinkStats { clicks, updatedAt, link }.
use async_graphql::{
    ComplexObject, Context, EmptyMutation, EmptySubscription, Object, Result as GqlResult, Schema,
    SimpleObject,
};
use async_graphql_axum::{GraphQLRequest, GraphQLResponse};
use axum::extract::Extension;
use deadpool_postgres::Pool;

pub(crate) type AppSchema = Schema<QueryRoot, EmptyMutation, EmptySubscription>;

pub(crate) fn schema(pool: Pool) -> AppSchema {
    Schema::build(QueryRoot, EmptyMutation, EmptySubscription)
        .data(pool)
        .finish()
}

pub(crate) async fn handler(
    Extension(schema): Extension<AppSchema>,
    req: GraphQLRequest,
) -> GraphQLResponse {
    GraphQLResponse(async_graphql::BatchResponse::Single(
        schema.execute(req.into_inner()).await,
    ))
}

fn err(e: impl std::fmt::Display) -> async_graphql::Error {
    async_graphql::Error::new(e.to_string())
}

#[derive(Clone, SimpleObject)]
#[graphql(complex)]
pub(crate) struct LinkObj {
    #[graphql(skip)]
    id: i64,
    code: String,
    url: String,
}

#[ComplexObject]
impl LinkObj {
    async fn stats(&self, ctx: &Context<'_>) -> GqlResult<Option<LinkStatsObj>> {
        let pool = ctx.data::<Pool>()?;
        let client = pool.get().await.map_err(err)?;
        let stmt = client
            .prepare_cached("SELECT clicks, updated_at FROM link_stats WHERE link_id::bigint = $1")
            .await
            .map_err(err)?;
        let row = client
            .query_opt(&stmt, &[&self.id])
            .await
            .map_err(err)?;
        Ok(row.map(|r| LinkStatsObj {
            link_id: self.id,
            clicks: r.get(0),
            updated_at: r.get(1),
        }))
    }
}

#[derive(Clone, SimpleObject)]
#[graphql(complex)]
pub(crate) struct LinkStatsObj {
    #[graphql(skip)]
    link_id: i64,
    clicks: i32,
    updated_at: i64,
}

#[ComplexObject]
impl LinkStatsObj {
    async fn link(&self, ctx: &Context<'_>) -> GqlResult<Option<LinkObj>> {
        let pool = ctx.data::<Pool>()?;
        let client = pool.get().await.map_err(err)?;
        let stmt = client
            .prepare_cached("SELECT id, code, url FROM links WHERE id = $1")
            .await
            .map_err(err)?;
        let row = client
            .query_opt(&stmt, &[&self.link_id])
            .await
            .map_err(err)?;
        Ok(row.map(|r| LinkObj {
            id: r.get(0),
            code: r.get(1),
            url: r.get(2),
        }))
    }
}

pub(crate) struct QueryRoot;

#[Object]
impl QueryRoot {
    async fn link(&self, ctx: &Context<'_>, code: String) -> GqlResult<Option<LinkObj>> {
        let pool = ctx.data::<Pool>()?;
        let client = pool.get().await.map_err(err)?;
        let stmt = client
            .prepare_cached("SELECT id, code, url FROM links WHERE code = $1")
            .await
            .map_err(err)?;
        let row = client.query_opt(&stmt, &[&code]).await.map_err(err)?;
        Ok(row.map(|r| LinkObj {
            id: r.get(0),
            code: r.get(1),
            url: r.get(2),
        }))
    }
}
