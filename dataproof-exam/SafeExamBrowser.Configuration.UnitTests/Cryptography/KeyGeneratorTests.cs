/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * 
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using System;
using System.Threading.Tasks;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using Moq;
using SafeExamBrowser.Configuration.Contracts;
using SafeExamBrowser.Configuration.Cryptography;
using SafeExamBrowser.Integrity.Contracts;
using SafeExamBrowser.Logging.Contracts;

namespace SafeExamBrowser.Configuration.UnitTests.Cryptography
{
	[TestClass]
	public class KeyGeneratorTests
	{
		private AppConfig appConfig;
		private Mock<IIntegrityModule> integrityModule;
		private Mock<ILogger> logger;
		private KeyGenerator sut;

		[TestInitialize]
		public void Initialize()
		{
			appConfig = new AppConfig();
			integrityModule = new Mock<IIntegrityModule>();
			logger = new Mock<ILogger>();

			sut = new KeyGenerator(appConfig, integrityModule.Object, logger.Object);
		}

		[TestMethod]
		public void CalculateBrowserExamKeyHash_MustFailWithoutUrl()
		{
			Assert.Throws<Exception>(() => sut.CalculateBrowserExamKeyHash(default, default, default));
		}

		[TestMethod]
		public void CalculateConfigurationKeyHash_MustFailWithoutUrl()
		{
			Assert.Throws<Exception>(() => sut.CalculateConfigurationKeyHash(default, default));
		}

		[TestMethod]
		public void MustAllowForConcurrentKeyHashCalculation()
		{
			Parallel.For(0, 1000, (_) =>
			{
				sut.CalculateBrowserExamKeyHash(default, default, "https://www.safeexambrowser.org");
				sut.CalculateConfigurationKeyHash(default, "https://www.safeexambrowser.org");
			});
		}

		[TestMethod]
		public void CalculateConfigurationKeyHash_MustMatchContractTestVectors()
		{
			var key = DataProofProtocol.DEFAULT_DEV_CONFIGURATION_KEY;

			Assert.AreEqual(
				"48bc3c54e557f1c6d87da2b4d2eb630a30bdf42795c18eb8ed57909b4537269c",
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/"));

			var expectedChallengeHash = "05333ba20bd5dcd0a42196fb2b5956ac41c03c49f91a06b2c80747e95f90d53f";
			Assert.AreEqual(
				expectedChallengeHash,
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio"));
			Assert.AreEqual(
				expectedChallengeHash,
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio#secao-2"));

			Assert.AreEqual(
				"c091631365726ca39aa970b16c9d67a684db614c371cb27a42dd565a12966023",
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio/"));

			Assert.AreEqual(
				"42bd22208d2e40bd211fef14ace589e6508607616e6c0d68ec1aca72c95162b7",
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio?etapa=2&modo=prova"));
		}
	}
}
