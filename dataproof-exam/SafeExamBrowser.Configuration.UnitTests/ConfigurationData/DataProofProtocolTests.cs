/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * Copyright (c) 2026 DataProof
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using System;
using System.Linq;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using SafeExamBrowser.Configuration.ConfigurationData;
using SafeExamBrowser.Configuration.Contracts;
using SafeExamBrowser.Settings.Browser;
using SafeExamBrowser.Settings.Browser.Filter;
using SafeExamBrowser.Settings.Security;

namespace SafeExamBrowser.Configuration.UnitTests.ConfigurationData
{
	[TestClass]
	public class DataProofProtocolTests
	{
		[TestMethod]
		public void GetConfiguredStartUrl_MustReturnDefaultWhenNoOverride()
		{
			var url = DataProofProtocol.GetConfiguredStartUrl(_ => null, _ => null);

			Assert.AreEqual(DataProofProtocol.DEFAULT_START_URL, url);
		}

		[TestMethod]
		public void GetConfiguredStartUrl_MustRespectEnvironmentOverBuildMetadata()
		{
			var url = DataProofProtocol.GetConfiguredStartUrl(
				key => key == DataProofProtocol.ENV_START_URL ? "https://demo.dataproof.app/trilhas" : null,
				key => key == DataProofProtocol.BUILD_METADATA_START_URL ? "https://build.dataproof.app/" : null);

			Assert.AreEqual("https://demo.dataproof.app/trilhas", url);
		}

		[TestMethod]
		public void GetConfiguredStartUrl_MustFallbackWhenOverrideIsUnsafe()
		{
			var url = DataProofProtocol.GetConfiguredStartUrl(
				key => key == DataProofProtocol.ENV_START_URL ? "javascript:alert(1)" : null,
				_ => null);

			Assert.AreEqual(DataProofProtocol.DEFAULT_START_URL, url);
		}

		[TestMethod]
		public void GetQuitPasswordHash_MustValidateSha256Format()
		{
			var validHash = new string('A', 64);

			Assert.AreEqual(validHash.ToLowerInvariant(), DataProofProtocol.GetQuitPasswordHash(_ => validHash, _ => null));
			Assert.IsNull(DataProofProtocol.GetQuitPasswordHash(_ => "senha-em-texto-plano", _ => null));
			Assert.IsNull(DataProofProtocol.GetQuitPasswordHash(_ => null, _ => null));
		}

		[TestMethod]
		public void TryResolveTargetUrl_MustAllowStartAndAttemptLinks()
		{
			var okStart = DataProofProtocol.TryResolveTargetUrl(
				new Uri("dataproof://start"),
				DataProofProtocol.DEFAULT_START_URL,
				out var startTarget,
				out var startError,
				environmentProvider: _ => null,
				buildMetadataProvider: _ => null);

			Assert.IsTrue(okStart, startError);
			Assert.AreEqual("http://localhost:3000/", startTarget.AbsoluteUri);

			var okAttempt = DataProofProtocol.TryResolveTargetUrl(
				new Uri("dataproof://prova/tentativa_01-abc"),
				DataProofProtocol.DEFAULT_START_URL,
				out var attemptTarget,
				out var attemptError,
				environmentProvider: _ => null,
				buildMetadataProvider: _ => null);

			Assert.IsTrue(okAttempt, attemptError);
			Assert.AreEqual("http://localhost:3000/tentativas/tentativa_01-abc", attemptTarget.AbsoluteUri);

			var okChallenge = DataProofProtocol.TryResolveTargetUrl(
				new Uri("dataproof://prova/tentativa_01-abc/desafio"),
				DataProofProtocol.DEFAULT_START_URL,
				out var challengeTarget,
				out var challengeError,
				environmentProvider: _ => null,
				buildMetadataProvider: _ => null);

			Assert.IsTrue(okChallenge, challengeError);
			Assert.AreEqual("http://localhost:3000/tentativas/tentativa_01-abc/desafio", challengeTarget.AbsoluteUri);
		}

		[TestMethod]
		public void TryResolveTargetUrl_MustAllowAuthorizedExamQueryUrl()
		{
			var link = new Uri("dataproof://exam?url=http%3A%2F%2Flocalhost%3A3000%2Ftentativas%2F123%2Fdesafio");

			var ok = DataProofProtocol.TryResolveTargetUrl(
				link,
				DataProofProtocol.DEFAULT_START_URL,
				out var target,
				out var error,
				environmentProvider: _ => null,
				buildMetadataProvider: _ => null);

			Assert.IsTrue(ok, error);
			Assert.AreEqual("http://localhost:3000/tentativas/123/desafio", target.AbsoluteUri);
		}

		[TestMethod]
		public void TryResolveTargetUrl_MustAllowConfiguredAdditionalOrigin()
		{
			var link = new Uri("dataproof://exam?url=https%3A%2F%2Fdemo.dataproof.app%2Ftrilhas");

			var ok = DataProofProtocol.TryResolveTargetUrl(
				link,
				DataProofProtocol.DEFAULT_START_URL,
				out var target,
				out var error,
				environmentProvider: key => key == DataProofProtocol.ENV_ALLOWED_ORIGINS ? "https://demo.dataproof.app" : null,
				buildMetadataProvider: _ => null);

			Assert.IsTrue(ok, error);
			Assert.AreEqual("https://demo.dataproof.app/trilhas", target.AbsoluteUri);
		}

		[TestMethod]
		public void TryResolveTargetUrl_MustRejectUnauthorizedOrMaliciousLinks()
		{
			var maliciousLinks = new[]
			{
				"dataproof://exam?url=https%3A%2F%2Fevil.com%2Fphishing",
				"dataproof://exam?url=http%3A%2F%2Flocalhost%3A3000%40evil.com%2F",
				"dataproof://exam?url=http%3A%2F%2Flocalhost.evil.com%3A3000%2F",
				"dataproof://exam?url=http%3A%2F%2Flocalhost%3A8080%2F",
				"dataproof://exam?url=javascript%3Aalert(1)",
				"dataproof://exam?url=file%3A%2F%2F%2FC%3A%2FWindows%2Fwin.ini",
				"dataproof://exam",
				"dataproof://prova/..%2Fadmin",
				"dataproof://prova/123/outra-rota",
				"dataproof://evil.com/start"
			};

			foreach (var raw in maliciousLinks)
			{
				var ok = DataProofProtocol.TryResolveTargetUrl(
					new Uri(raw),
					DataProofProtocol.DEFAULT_START_URL,
					out var target,
					out var error,
					environmentProvider: _ => null,
					buildMetadataProvider: _ => null);

				Assert.IsFalse(ok, $"A URI '{raw}' deveria ter sido rejeitada.");
				Assert.IsNull(target);
				Assert.IsFalse(string.IsNullOrWhiteSpace(error));
			}
		}

		[TestMethod]
		public void ToExactSimplifiedFilterExpression_MustPrefixDottedHosts()
		{
			Assert.AreEqual("http://localhost:3000", DataProofProtocol.ToExactSimplifiedFilterExpression(new Uri("http://localhost:3000")));
			Assert.AreEqual("http://.127.0.0.1:3000", DataProofProtocol.ToExactSimplifiedFilterExpression(new Uri("http://127.0.0.1:3000")));
			Assert.AreEqual("https://.demo.dataproof.app:443", DataProofProtocol.ToExactSimplifiedFilterExpression(new Uri("https://demo.dataproof.app")));
		}

		[TestMethod]
		public void LoadDefaultSettings_MustApplyEmbeddedDataProofLockdownPolicies()
		{
			var dataValues = new DataValues();
			var settings = dataValues.LoadDefaultSettings();

			Assert.AreEqual(KioskMode.CreateNewDesktop, settings.Security.KioskMode);
			Assert.IsFalse(settings.Security.AllowWindowCapture);
			Assert.IsFalse(settings.Security.AllowReconfiguration);
			Assert.IsTrue(settings.Security.AllowTermination);

			Assert.IsFalse(settings.Keyboard.AllowAltF4);
			Assert.IsFalse(settings.Keyboard.AllowAltEsc);
			Assert.IsFalse(settings.Keyboard.AllowAltTab);
			Assert.IsFalse(settings.Keyboard.AllowCtrlEsc);
			Assert.IsFalse(settings.Keyboard.AllowPrintScreen);
			Assert.IsFalse(settings.Keyboard.AllowSystemKey);
			Assert.IsFalse(settings.Keyboard.AllowF12);

			Assert.IsFalse(settings.Browser.AllowPrint);
			Assert.IsFalse(settings.Browser.AllowConfigurationDownloads);
			Assert.IsFalse(settings.Browser.AllowDownloads);
			Assert.IsFalse(settings.Browser.MainWindow.AllowDeveloperConsole);
			Assert.IsFalse(settings.Browser.AdditionalWindow.AllowDeveloperConsole);
			Assert.IsTrue(settings.Browser.MainWindow.FullScreenMode);
			Assert.AreEqual(PopupPolicy.AllowSameHostAndWindow, settings.Browser.PopupPolicy);

			Assert.IsTrue(settings.Browser.Filter.ProcessMainRequests);
			Assert.IsFalse(settings.Browser.Filter.ProcessContentRequests);
			Assert.IsTrue(settings.Browser.Filter.Rules.Any(r => r.Result == FilterResult.Allow && r.Expression == "http://localhost:3000"));
			Assert.IsTrue(settings.Browser.Filter.Rules.Any(r => r.Result == FilterResult.Allow && r.Expression == "http://.127.0.0.1:3000"));
		}
	}
}
