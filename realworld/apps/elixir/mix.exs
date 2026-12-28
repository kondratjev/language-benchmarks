defmodule Bench.MixProject do
  use Mix.Project

  def project do
    [
      app: :bench,
      version: "0.1.0",
      elixir: "~> 1.19",
      start_permanent: Mix.env() == :prod,
      deps: deps()
    ]
  end

  def application do
    [extra_applications: [:logger, :crypto]]
  end

  defp deps do
    [
      {:bandit, "~> 1.16"},
      {:websock, "~> 0.5"},
      {:plug, "~> 1.21"},
      {:nimble_csv, "~> 1.2"},
      {:postgrex, "~> 0.23"},
      {:redix, "~> 1.10"},
      {:argon2_elixir, "~> 5.0"},
      {:bcrypt_elixir, "~> 4.0"},
      {:hackney, "~> 4.0"},
      {:ex_aws, "~> 2.8"},
      {:ex_aws_s3, "~> 2.6"},
      {:req, "~> 0.7"},
      {:joken, "~> 2.8"},
      {:grpc, "~> 0.9"},
      {:protobuf, "~> 0.12"},
      {:absinthe, "~> 1.7"}
    ]
  end
end
