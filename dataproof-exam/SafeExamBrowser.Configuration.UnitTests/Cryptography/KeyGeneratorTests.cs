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
				"ef0fb5beeb314c73188e7a2aaf51eafe322c7aa4837df2c7cacbe0ec5b4eb2b1",
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/"));

			var expectedChallengeHash = "69cc8c9354ea338b50298becf01e5429a60682d194b2cc172b6da3076df5332b";
			Assert.AreEqual(
				expectedChallengeHash,
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio"));
			Assert.AreEqual(
				expectedChallengeHash,
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio#secao-2"));

			Assert.AreEqual(
				"e6b9cf5964b6b4a6b39f574f0b943b23fddaff0db57da34783b98ddb026586bc",
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio/"));

			Assert.AreEqual(
				"dd624f82400728e542c18a40a2faedb0348b6c21325e78afecee970db9f1e440",
				sut.CalculateConfigurationKeyHash(key, "http://localhost:3000/tentativas/demo-01/desafio?etapa=2&modo=prova"));
		}
	}
}
