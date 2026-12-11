/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * Copyright (c) 2026 DataProof
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using System;
using System.Collections.Generic;
using System.Reflection;
using System.Text.RegularExpressions;

namespace SafeExamBrowser.Configuration.Contracts
{
	/// <summary>
	/// Define as configurações padrão embutidas e a validação segura do protocolo customizado <c>dataproof://</c>.
	/// </summary>
	public static class DataProofProtocol
	{
		/// <summary>
		/// Esquema de protocolo customizado registrado no sistema operacional.
		/// </summary>
		public const string SCHEME = "dataproof";

		/// <summary>
		/// URL padrão da prova local quando nenhum override de build ou ambiente é informado.
		/// </summary>
		public const string DEFAULT_START_URL = "http://localhost:3000/";

		/// <summary>
		/// Rota relativa padrão utilizada como QuitUrl da sessão de prova.
		/// </summary>
		public const string DEFAULT_QUIT_PATH = "/sair-prova";

		/// <summary>
		/// Variável de ambiente opcional para sobrescrever a URL padrão da prova.
		/// </summary>
		public const string ENV_START_URL = "DATAPROOF_EXAM_URL";

		/// <summary>
		/// Variável de ambiente opcional com lista de origens permitidas separadas por vírgula ou ponto e vírgula.
		/// </summary>
		public const string ENV_ALLOWED_ORIGINS = "DATAPROOF_ALLOWED_ORIGINS";

		/// <summary>
		/// Variável de ambiente opcional com o hash SHA-256 (64 hex) da senha de saída da sessão.
		/// </summary>
		public const string ENV_QUIT_PASSWORD_HASH = "DATAPROOF_QUIT_PASSWORD_HASH";

		/// <summary>
		/// Variável de ambiente opcional com a ConfigurationKey (64 hex) enviada em X-SafeExamBrowser-ConfigKeyHash.
		/// </summary>
		public const string ENV_CONFIGURATION_KEY = "DATAPROOF_CONFIG_KEY";

		/// <summary>
		/// Chaves de AssemblyMetadata preenchidas opcionalmente no momento do build via MSBuild.
		/// </summary>
		public const string BUILD_METADATA_START_URL = "DataProof.ExamUrl";
		public const string BUILD_METADATA_ALLOWED_ORIGINS = "DataProof.AllowedOrigins";
		public const string BUILD_METADATA_QUIT_PASSWORD_HASH = "DataProof.QuitPasswordHash";
		public const string BUILD_METADATA_CONFIGURATION_KEY = "DataProof.ConfigKey";

		/// <summary>
		/// ConfigurationKey determinística exclusiva de desenvolvimento local (equivalente à Config Key
		/// do arquivo <c>config/dataproof-plano-b-local.seb</c>, sem segredos).
		/// Em demo/produção deve ser rotacionada fora do repositório via <c>DataProofConfigKey</c> (build)
		/// ou <c>DATAPROOF_CONFIG_KEY</c> (ambiente).
		/// </summary>
		public const string DEFAULT_DEV_CONFIGURATION_KEY = "7089a074c0f471188da90a04ad1da53ccc446a3b280cb73b1931fb272cf70c9c";

		private static readonly string[] DEFAULT_ALLOWED_ORIGINS =
		{
			"http://localhost:3000",
			"http://127.0.0.1:3000"
		};

		private static readonly Regex ExamIdPattern = new Regex(@"^[a-zA-Z0-9_-]{1,128}$", RegexOptions.Compiled);
		private static readonly Regex Sha256HexPattern = new Regex(@"^[0-9a-fA-F]{64}$", RegexOptions.Compiled);
		private static readonly Regex AlphanumericHostPattern = new Regex(@"^[a-zA-Z0-9]+$", RegexOptions.Compiled);

		/// <summary>
		/// Verifica se a URI utiliza o esquema configurado do DataProof (padrão <c>dataproof</c>).
		/// </summary>
		public static bool IsDataProofUri(Uri uri, string scheme = null)
		{
			var expectedScheme = string.IsNullOrWhiteSpace(scheme) ? SCHEME : scheme;

			return uri != null && string.Equals(uri.Scheme, expectedScheme, StringComparison.OrdinalIgnoreCase);
		}

		/// <summary>
		/// Obtém a URL inicial da prova respeitando a precedência: variável de ambiente -> metadado de build -> padrão embutido.
		/// </summary>
		public static string GetConfiguredStartUrl(Func<string, string> environmentProvider = null, Func<string, string> buildMetadataProvider = null)
		{
			var envValue = ReadEnvironment(ENV_START_URL, environmentProvider);

			if (TryParseHttpUri(envValue, out var envUri))
			{
				return envUri.AbsoluteUri;
			}

			var buildValue = ReadBuildMetadata(BUILD_METADATA_START_URL, buildMetadataProvider);

			if (TryParseHttpUri(buildValue, out var buildUri))
			{
				return buildUri.AbsoluteUri;
			}

			return DEFAULT_START_URL;
		}

		/// <summary>
		/// Obtém o hash SHA-256 da senha de saída a partir de variável de ambiente ou metadado de build, sem segredos fixos no código.
		/// Retorna <c>null</c> quando não configurado ou em formato inválido.
		/// </summary>
		public static string GetQuitPasswordHash(Func<string, string> environmentProvider = null, Func<string, string> buildMetadataProvider = null)
		{
			var envValue = ReadEnvironment(ENV_QUIT_PASSWORD_HASH, environmentProvider);

			if (IsValidSha256Hash(envValue))
			{
				return envValue.Trim().ToLowerInvariant();
			}

			var buildValue = ReadBuildMetadata(BUILD_METADATA_QUIT_PASSWORD_HASH, buildMetadataProvider);

			if (IsValidSha256Hash(buildValue))
			{
				return buildValue.Trim().ToLowerInvariant();
			}

			return null;
		}

		/// <summary>
		/// Verifica se o valor informado corresponde a uma ConfigurationKey SHA-256 válida (64 caracteres hexadecimais).
		/// </summary>
		public static bool IsValidConfigurationKey(string value)
		{
			return IsValidSha256Hash(value);
		}

		/// <summary>
		/// Obtém a ConfigurationKey determinística da sessão respeitando a precedência:
		/// variável de ambiente (<c>DATAPROOF_CONFIG_KEY</c>) -> metadado de build (<c>DataProof.ConfigKey</c>) ->
		/// chave canônica de desenvolvimento local alinhada ao Plano B (<c>config/dataproof-plano-b-local.seb</c>).
		/// </summary>
		public static string GetConfigurationKey(Func<string, string> environmentProvider = null, Func<string, string> buildMetadataProvider = null)
		{
			var envValue = ReadEnvironment(ENV_CONFIGURATION_KEY, environmentProvider);

			if (IsValidSha256Hash(envValue))
			{
				return envValue.Trim().ToLowerInvariant();
			}

			var buildValue = ReadBuildMetadata(BUILD_METADATA_CONFIGURATION_KEY, buildMetadataProvider);

			if (IsValidSha256Hash(buildValue))
			{
				return buildValue.Trim().ToLowerInvariant();
			}

			return DEFAULT_DEV_CONFIGURATION_KEY;
		}

		/// <summary>
		/// Constrói a URL de encerramento controlada (<c>/sair-prova</c>) na mesma origem da URL inicial da prova.
		/// </summary>
		public static string GetQuitUrl(string startUrl)
		{
			var baseUri = ResolveBaseUri(startUrl);
			var builder = new UriBuilder(baseUri.Scheme, baseUri.Host, baseUri.Port, DEFAULT_QUIT_PATH);

			return builder.Uri.AbsoluteUri;
		}

		/// <summary>
		/// Retorna a lista deduplicada de origens HTTP/HTTPS autorizadas para navegação, mídia e links <c>dataproof://</c>.
		/// </summary>
		public static IReadOnlyList<Uri> GetAllowedOrigins(string startUrl = null, Func<string, string> environmentProvider = null, Func<string, string> buildMetadataProvider = null)
		{
			var origins = new List<Uri>();

			foreach (var rawDefault in DEFAULT_ALLOWED_ORIGINS)
			{
				AddOriginIfValid(origins, rawDefault);
			}

			if (TryParseHttpUri(startUrl, out var startUri))
			{
				AddOriginIfValid(origins, startUri.GetLeftPart(UriPartial.Authority));
			}

			var buildOrigins = ReadBuildMetadata(BUILD_METADATA_ALLOWED_ORIGINS, buildMetadataProvider);
			AddOriginsFromList(origins, buildOrigins);

			var envOrigins = ReadEnvironment(ENV_ALLOWED_ORIGINS, environmentProvider);
			AddOriginsFromList(origins, envOrigins);

			return origins;
		}

		/// <summary>
		/// Gera a expressão de filtro simplificado (SimplifiedRule) garantindo correspondência exata de esquema, host e porta.
		/// </summary>
		public static string ToExactSimplifiedFilterExpression(Uri origin)
		{
			if (origin == null)
			{
				throw new ArgumentNullException(nameof(origin));
			}

			var host = AlphanumericHostPattern.IsMatch(origin.Host) ? origin.Host : $".{origin.Host}";

			return $"{origin.Scheme}://{host}:{origin.Port}";
		}

		/// <summary>
		/// Verifica se uma URL de destino (ou origem) pertence estritamente à lista de origens autorizadas.
		/// Rejeita esquemas não HTTP/HTTPS e credenciais embutidas (UserInfo) para mitigar bypasses.
		/// </summary>
		public static bool IsAllowedTargetUri(Uri targetUri, IEnumerable<Uri> allowedOrigins)
		{
			if (!IsSafeHttpUri(targetUri) || allowedOrigins == null)
			{
				return false;
			}

			foreach (var origin in allowedOrigins)
			{
				if (origin != null &&
					string.Equals(origin.Scheme, targetUri.Scheme, StringComparison.OrdinalIgnoreCase) &&
					string.Equals(origin.Host, targetUri.Host, StringComparison.OrdinalIgnoreCase) &&
					origin.Port == targetUri.Port)
				{
					return true;
				}
			}

			return false;
		}

		/// <summary>
		/// Verifica se uma string de origem (ex.: passada por callbacks de permissão de mídia do CefSharp) é autorizada.
		/// </summary>
		public static bool IsOriginAllowed(string originUrl, string startUrl = null, Func<string, string> environmentProvider = null, Func<string, string> buildMetadataProvider = null)
		{
			if (!TryParseHttpUri(originUrl, out var originUri))
			{
				return false;
			}

			var allowedOrigins = GetAllowedOrigins(startUrl, environmentProvider, buildMetadataProvider);

			return IsAllowedTargetUri(originUri, allowedOrigins);
		}

		/// <summary>
		/// Resolve e valida uma URI <c>dataproof://</c> para uma URL HTTP/HTTPS autorizada da prova.
		/// Formatos aceitos:
		/// <list type="bullet">
		/// <item><description><c>dataproof://start</c> (ou <c>dataproof://open</c> sem parâmetros): abre a URL inicial embutida.</description></item>
		/// <item><description><c>dataproof://prova/&lt;id&gt;</c> (ou <c>/desafio</c>): abre <c>{origem}/tentativas/&lt;id&gt;[/desafio]</c>.</description></item>
		/// <item><description><c>dataproof://tentativas/&lt;id&gt;</c> (ou <c>/desafio</c>): abre <c>{origem}/tentativas/&lt;id&gt;[/desafio]</c>.</description></item>
		/// <item><description><c>dataproof://exam?url=&lt;url&gt;</c> (ou <c>dataproof://open?url=&lt;url&gt;</c>): abre a URL somente se estiver na allowlist de origens.</description></item>
		/// </list>
		/// </summary>
		public static bool TryResolveTargetUrl(
			Uri protocolUri,
			string defaultStartUrl,
			out Uri targetUri,
			out string errorReason,
			string scheme = null,
			Func<string, string> environmentProvider = null,
			Func<string, string> buildMetadataProvider = null)
		{
			targetUri = null;
			errorReason = null;

			if (!IsDataProofUri(protocolUri, scheme))
			{
				errorReason = "Esquema de protocolo diferente do esperado.";
				return false;
			}

			if (!string.IsNullOrEmpty(protocolUri.UserInfo))
			{
				errorReason = "Credenciais embutidas na URI do protocolo não são permitidas.";
				return false;
			}

			var baseStartUri = ResolveBaseUri(defaultStartUrl);
			var allowedOrigins = GetAllowedOrigins(baseStartUri.AbsoluteUri, environmentProvider, buildMetadataProvider);
			var action = (protocolUri.Host ?? string.Empty).Trim().ToLowerInvariant();
			var query = ParseQueryString(protocolUri.Query);

			if (string.IsNullOrEmpty(action) || action == "start")
			{
				if (query.ContainsKey("url"))
				{
					return ValidateExplicitTargetUrl(query["url"], allowedOrigins, out targetUri, out errorReason);
				}

				if (!IsEmptyOrRootPath(protocolUri.AbsolutePath))
				{
					errorReason = $"Caminho não suportado para ação '{action}': '{protocolUri.AbsolutePath}'.";
					return false;
				}

				targetUri = baseStartUri;
				return true;
			}

			if (action == "exam" || action == "open")
			{
				if (query.TryGetValue("url", out var rawTargetUrl) && !string.IsNullOrWhiteSpace(rawTargetUrl))
				{
					return ValidateExplicitTargetUrl(rawTargetUrl, allowedOrigins, out targetUri, out errorReason);
				}

				if (action == "open" && IsEmptyOrRootPath(protocolUri.AbsolutePath))
				{
					targetUri = baseStartUri;
					return true;
				}

				errorReason = "O parâmetro obrigatório 'url' não foi informado na URI dataproof://exam.";
				return false;
			}

			if (action == "prova" || action == "tentativas")
			{
				return TryBuildAttemptUrl(baseStartUri, protocolUri.AbsolutePath, out targetUri, out errorReason);
			}

			errorReason = $"Ação de protocolo não reconhecida: '{action}'.";
			return false;
		}

		private static bool ValidateExplicitTargetUrl(string rawTargetUrl, IReadOnlyList<Uri> allowedOrigins, out Uri targetUri, out string errorReason)
		{
			targetUri = null;
			errorReason = null;

			if (!TryParseHttpUri(rawTargetUrl, out var parsedUri))
			{
				errorReason = $"URL de destino inválida ou esquema não permitido: '{rawTargetUrl}'.";
				return false;
			}

			if (!IsAllowedTargetUri(parsedUri, allowedOrigins))
			{
				errorReason = $"Origem não autorizada para abertura via dataproof://: '{parsedUri.GetLeftPart(UriPartial.Authority)}'.";
				return false;
			}

			targetUri = parsedUri;
			return true;
		}

		private static bool TryBuildAttemptUrl(Uri baseStartUri, string absolutePath, out Uri targetUri, out string errorReason)
		{
			targetUri = null;
			errorReason = null;

			var segments = (absolutePath ?? string.Empty)
				.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);

			if (segments.Length == 0 || segments.Length > 2)
			{
				errorReason = $"Formato de caminho inválido para tentativa: '{absolutePath}'.";
				return false;
			}

			var attemptId = Uri.UnescapeDataString(segments[0]);

			if (!ExamIdPattern.IsMatch(attemptId))
			{
				errorReason = $"Identificador de tentativa inválido: '{attemptId}'.";
				return false;
			}

			var path = $"/tentativas/{attemptId}";

			if (segments.Length == 2)
			{
				var subRoute = Uri.UnescapeDataString(segments[1]);

				if (!string.Equals(subRoute, "desafio", StringComparison.OrdinalIgnoreCase))
				{
					errorReason = $"Sub-rota de tentativa não permitida: '{subRoute}'.";
					return false;
				}

				path += "/desafio";
			}

			var builder = new UriBuilder(baseStartUri.Scheme, baseStartUri.Host, baseStartUri.Port, path);
			targetUri = builder.Uri;
			return true;
		}

		private static bool IsEmptyOrRootPath(string path)
		{
			return string.IsNullOrEmpty(path) || path == "/";
		}

		private static bool TryParseHttpUri(string value, out Uri uri)
		{
			uri = null;

			if (string.IsNullOrWhiteSpace(value))
			{
				return false;
			}

			if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out var parsed))
			{
				return false;
			}

			if (!IsSafeHttpUri(parsed))
			{
				return false;
			}

			uri = parsed;
			return true;
		}

		private static bool IsSafeHttpUri(Uri uri)
		{
			if (uri == null || !uri.IsAbsoluteUri)
			{
				return false;
			}

			var isHttp = string.Equals(uri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
				string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase);

			if (!isHttp)
			{
				return false;
			}

			if (string.IsNullOrWhiteSpace(uri.Host) || !string.IsNullOrEmpty(uri.UserInfo))
			{
				return false;
			}

			return true;
		}

		private static Uri ResolveBaseUri(string startUrl)
		{
			return TryParseHttpUri(startUrl, out var parsed) ? parsed : new Uri(DEFAULT_START_URL, UriKind.Absolute);
		}

		private static void AddOriginsFromList(List<Uri> origins, string rawList)
		{
			if (string.IsNullOrWhiteSpace(rawList))
			{
				return;
			}

			var parts = rawList.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries);

			foreach (var part in parts)
			{
				AddOriginIfValid(origins, part);
			}
		}

		private static void AddOriginIfValid(List<Uri> origins, string rawOrigin)
		{
			if (!TryParseHttpUri(rawOrigin, out var parsed))
			{
				return;
			}

			var normalized = new Uri(parsed.GetLeftPart(UriPartial.Authority), UriKind.Absolute);
			var alreadyExists = false;

			foreach (var existing in origins)
			{
				if (string.Equals(existing.Scheme, normalized.Scheme, StringComparison.OrdinalIgnoreCase) &&
					string.Equals(existing.Host, normalized.Host, StringComparison.OrdinalIgnoreCase) &&
					existing.Port == normalized.Port)
				{
					alreadyExists = true;
					break;
				}
			}

			if (!alreadyExists)
			{
				origins.Add(normalized);
			}
		}

		private static bool IsValidSha256Hash(string value)
		{
			return !string.IsNullOrWhiteSpace(value) && Sha256HexPattern.IsMatch(value.Trim());
		}

		private static string ReadEnvironment(string key, Func<string, string> environmentProvider)
		{
			return environmentProvider != null ? environmentProvider(key) : Environment.GetEnvironmentVariable(key);
		}

		private static string ReadBuildMetadata(string key, Func<string, string> buildMetadataProvider)
		{
			if (buildMetadataProvider != null)
			{
				return buildMetadataProvider(key);
			}

			foreach (var attribute in typeof(DataProofProtocol).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>())
			{
				if (string.Equals(attribute.Key, key, StringComparison.OrdinalIgnoreCase))
				{
					return attribute.Value;
				}
			}

			return null;
		}

		private static IDictionary<string, string> ParseQueryString(string query)
		{
			var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

			if (string.IsNullOrWhiteSpace(query))
			{
				return result;
			}

			var trimmed = query.StartsWith("?") ? query.Substring(1) : query;
			var pairs = trimmed.Split(new[] { '&' }, StringSplitOptions.RemoveEmptyEntries);

			foreach (var pair in pairs)
			{
				var separatorIndex = pair.IndexOf('=');

				if (separatorIndex >= 0)
				{
					var key = Uri.UnescapeDataString(pair.Substring(0, separatorIndex).Replace("+", " "));
					var value = Uri.UnescapeDataString(pair.Substring(separatorIndex + 1).Replace("+", " "));
					result[key] = value;
				}
				else
				{
					var key = Uri.UnescapeDataString(pair.Replace("+", " "));
					result[key] = string.Empty;
				}
			}

			return result;
		}
	}
}
