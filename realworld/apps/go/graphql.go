package main

import (
	"context"
	"errors"
	"io"
	"net/http"

	json "github.com/goccy/go-json"
	"github.com/graphql-go/graphql"
	"github.com/jackc/pgx/v5"
)

type appCtxKey struct{}

type gqlLink struct {
	app  *app
	id   int64
	code string
	url  string
}

type gqlStats struct {
	parent    *gqlLink
	clicks    int
	updatedAt int64
}

func buildGraphQLSchema(a *app) graphql.Schema {
	var linkType, linkStatsType *graphql.Object

	linkStatsType = graphql.NewObject(graphql.ObjectConfig{
		Name: "LinkStats",
		Fields: graphql.FieldsThunk(func() graphql.Fields {
			return graphql.Fields{
				"clicks": &graphql.Field{
					Type: graphql.NewNonNull(graphql.Int),
					Resolve: func(p graphql.ResolveParams) (any, error) {
						return p.Source.(*gqlStats).clicks, nil
					},
				},
				"updatedAt": &graphql.Field{
					Type: graphql.NewNonNull(graphql.Int),
					Resolve: func(p graphql.ResolveParams) (any, error) {
						return int(p.Source.(*gqlStats).updatedAt), nil
					},
				},
				"link": &graphql.Field{
					Type: linkType,
					Resolve: func(p graphql.ResolveParams) (any, error) {
						return p.Source.(*gqlStats).parent, nil
					},
				},
			}
		}),
	})

	linkType = graphql.NewObject(graphql.ObjectConfig{
		Name: "Link",
		Fields: graphql.FieldsThunk(func() graphql.Fields {
			return graphql.Fields{
				"code": &graphql.Field{
					Type: graphql.NewNonNull(graphql.String),
					Resolve: func(p graphql.ResolveParams) (any, error) {
						return p.Source.(*gqlLink).code, nil
					},
				},
				"url": &graphql.Field{
					Type: graphql.NewNonNull(graphql.String),
					Resolve: func(p graphql.ResolveParams) (any, error) {
						return p.Source.(*gqlLink).url, nil
					},
				},
				"stats": &graphql.Field{
					Type: linkStatsType,
					Resolve: func(p graphql.ResolveParams) (any, error) {
						src := p.Source.(*gqlLink)
						var clicks int
						var updatedAt int64
						err := src.app.pool.QueryRow(src.app.ctx,
							"SELECT clicks, updated_at FROM link_stats WHERE link_id = $1", src.id).Scan(&clicks, &updatedAt)
						if errors.Is(err, pgx.ErrNoRows) {
							return nil, nil
						}
						if err != nil {
							return nil, err
						}
						return &gqlStats{parent: src, clicks: clicks, updatedAt: updatedAt}, nil
					},
				},
			}
		}),
	})

	query := graphql.NewObject(graphql.ObjectConfig{
		Name: "Query",
		Fields: graphql.Fields{
			"link": &graphql.Field{
				Type: linkType,
				Args: graphql.FieldConfigArgument{
					"code": &graphql.ArgumentConfig{Type: graphql.NewNonNull(graphql.String)},
				},
				Resolve: func(p graphql.ResolveParams) (any, error) {
					a, ok := p.Context.Value(appCtxKey{}).(*app)
					if !ok {
						return nil, errors.New("app not configured")
					}
					code, _ := p.Args["code"].(string)
					var id int64
					var gotCode, url string
					err := a.pool.QueryRow(a.ctx, "SELECT id, code, url FROM links WHERE code = $1", code).Scan(&id, &gotCode, &url)
					if errors.Is(err, pgx.ErrNoRows) {
						return nil, nil
					}
					if err != nil {
						return nil, err
					}
					return &gqlLink{app: a, id: id, code: gotCode, url: url}, nil
				},
			},
		},
	})
	schema, err := graphql.NewSchema(graphql.SchemaConfig{Query: query})
	if err != nil {
		panic(err)
	}
	return schema
}

func (a *app) graphqlHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Query         string                 `json:"query"`
		Variables     map[string]interface{} `json:"variables"`
		OperationName string                 `json:"operationName"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil || req.Query == "" {
		writeRaw(w, http.StatusBadRequest, `{"errors":[{"message":"bad request"}]}`)
		return
	}
	result := graphql.Do(graphql.Params{
		Schema:         a.gqlSchema,
		RequestString:  req.Query,
		VariableValues: req.Variables,
		OperationName:  req.OperationName,
		Context:        context.WithValue(a.ctx, appCtxKey{}, a),
	})
	out, err := json.Marshal(result)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"errors":[{"message":"marshal error"}]}`)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(out)
}
