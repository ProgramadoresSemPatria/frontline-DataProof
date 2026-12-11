/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * Copyright (c) 2026 DataProof
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using CefSharp;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using Moq;
using SafeExamBrowser.Browser.Handlers;
using SafeExamBrowser.Configuration.Contracts;
using SafeExamBrowser.Logging.Contracts;
using BrowserSettings = SafeExamBrowser.Settings.Browser.BrowserSettings;

namespace SafeExamBrowser.Browser.UnitTests.Handlers
{
	[TestClass]
	public class PermissionHandlerTests
	{
		private Mock<ILogger> logger;
		private BrowserSettings settings;
		private TestablePermissionHandler sut;

		[TestInitialize]
		public void Initialize()
		{
			logger = new Mock<ILogger>();
			settings = new BrowserSettings
			{
				StartUrl = DataProofProtocol.DEFAULT_START_URL
			};
			sut = new TestablePermissionHandler(logger.Object, settings);
		}

		[TestMethod]
		public void MustGrantCameraAndMicrophoneForAuthorizedOrigin()
		{
			var callback = new Mock<IMediaAccessCallback>();
			var requested = MediaAccessPermissionType.DeviceAudioCapture | MediaAccessPermissionType.DeviceVideoCapture;

			var handled = sut.OnRequestMediaAccessPermission(
				Mock.Of<IWebBrowser>(),
				Mock.Of<IBrowser>(),
				Mock.Of<IFrame>(),
				"http://localhost:3000",
				requested,
				callback.Object);

			Assert.IsTrue(handled);
			callback.Verify(c => c.Continue(requested), Times.Once);
			callback.Verify(c => c.Cancel(), Times.Never);
		}

		[TestMethod]
		public void MustDenyMediaForUnauthorizedOrigin()
		{
			var callback = new Mock<IMediaAccessCallback>();
			var requested = MediaAccessPermissionType.DeviceAudioCapture | MediaAccessPermissionType.DeviceVideoCapture;

			var handled = sut.OnRequestMediaAccessPermission(
				Mock.Of<IWebBrowser>(),
				Mock.Of<IBrowser>(),
				Mock.Of<IFrame>(),
				"https://evil.example.com",
				requested,
				callback.Object);

			Assert.IsTrue(handled);
			callback.Verify(c => c.Cancel(), Times.Once);
			callback.Verify(c => c.Continue(It.IsAny<MediaAccessPermissionType>()), Times.Never);
		}

		[TestMethod]
		public void MustNotGrantDesktopCaptureEvenForAuthorizedOrigin()
		{
			var callback = new Mock<IMediaAccessCallback>();
			var requested = MediaAccessPermissionType.DesktopAudioCapture | MediaAccessPermissionType.DesktopVideoCapture;

			var handled = sut.OnRequestMediaAccessPermission(
				Mock.Of<IWebBrowser>(),
				Mock.Of<IBrowser>(),
				Mock.Of<IFrame>(),
				"http://localhost:3000",
				requested,
				callback.Object);

			Assert.IsTrue(handled);
			callback.Verify(c => c.Cancel(), Times.Once);
			callback.Verify(c => c.Continue(It.IsAny<MediaAccessPermissionType>()), Times.Never);
		}

		private class TestablePermissionHandler : PermissionHandler
		{
			internal TestablePermissionHandler(ILogger logger, BrowserSettings settings) : base(logger, settings)
			{
			}

			public new bool OnRequestMediaAccessPermission(
				IWebBrowser chromiumWebBrowser,
				IBrowser browser,
				IFrame frame,
				string requestingOrigin,
				MediaAccessPermissionType requestedPermissions,
				IMediaAccessCallback callback)
			{
				return base.OnRequestMediaAccessPermission(chromiumWebBrowser, browser, frame, requestingOrigin, requestedPermissions, callback);
			}
		}
	}
}
