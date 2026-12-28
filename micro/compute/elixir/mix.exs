defmodule MicroBench.MixProject do
  use Mix.Project

  def project do
    [
      app: :micro_bench,
      version: "0.1.0",
      elixir: "~> 1.19",
      start_permanent: false,
      deps: deps()
    ]
  end

  def application do
    [extra_applications: [:logger]]
  end

  defp deps do
    [{:msgpax, "~> 2.4"}, {:brotli, "~> 0.3"}, {:ex_json_schema, "~> 0.11"}]
  end
end
