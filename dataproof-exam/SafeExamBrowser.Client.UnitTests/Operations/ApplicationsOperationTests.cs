/*
 * Copyright (c) 2026 ETH Zürich, IT Services
 * 
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

using System;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using Moq;
using SafeExamBrowser.Applications.Contracts;
using SafeExamBrowser.Client.Operations;
using SafeExamBrowser.Core.Contracts.OperationModel;
using SafeExamBrowser.I18n.Contracts;
using SafeExamBrowser.Logging.Contracts;
using SafeExamBrowser.Monitoring.Contracts.Applications;
using SafeExamBrowser.Settings;
using SafeExamBrowser.Settings.Applications;
using SafeExamBrowser.Settings.Security;
using SafeExamBrowser.UserInterface.Contracts.FileSystemDialog;
using SafeExamBrowser.UserInterface.Contracts.MessageBox;
using SafeExamBrowser.UserInterface.Contracts.Windows;
using IWindow = SafeExamBrowser.UserInterface.Contracts.Windows.IWindow;

namespace SafeExamBrowser.Client.UnitTests.Operations
{
	[TestClass]
	public class ApplicationsOperationTests
	{
		private ClientContext context;
		private Mock<IApplicationFactory> factory;
		private Mock<IFileSystemDialog> fileSystemDialog;
		private Mock<IMessageBox> messageBox;
		private Mock<IApplicationMonitor> monitor;
		private Mock<ISplashScreen> splashScreen;
		private Mock<ILogger> logger;
		private Mock<IText> text;

		private ApplicationsOperation sut;

		[TestInitialize]
		public void Initialize()
		{
			context = new ClientContext();
			factory = new Mock<IApplicationFactory>();
			fileSystemDialog = new Mock<IFileSystemDialog>();
			logger = new Mock<ILogger>();
			messageBox = new Mock<IMessageBox>();
			monitor = new Mock<IApplicationMonitor>();
			splashScreen = new Mock<ISplashScreen>();
			text = new Mock<IText>();

			context.Settings = new AppSettings();
			text.Setup(t => t.Get(It.IsAny<TextKey>())).Returns(string.Empty);

			sut = new ApplicationsOperation(context, factory.Object, fileSystemDialog.Object, logger.Object, messageBox.Object, monitor.Object, splashScreen.Object, text.Object);
		}

		[TestMethod]
		public void Perform_MustBlockImmediatelyWhenProhibitedApplicationIsRunning()
		{
			var initialization = new InitializationResult();
			var displayedMessage = default(string);
			var displayedTitle = default(string);

			context.Settings.Security.KioskMode = KioskMode.CreateNewDesktop;
			context.Settings.Applications.Whitelist.Add(new WhitelistApplication { ExecutableName = "calc.exe" });

			initialization.RunningApplications.Add(new RunningApplication("obs64.exe"));
			initialization.RunningApplications.Add(new RunningApplication("AnyDesk.exe"));
			initialization.RunningApplications.Add(new RunningApplication("Cluely.exe"));

			text.Setup(t => t.Get(TextKey.MessageBox_ProhibitedApplicationsDetected))
				.Returns("Close the prohibited applications below before starting:");
			text.Setup(t => t.Get(TextKey.MessageBox_ProhibitedApplicationsDetectedTitle))
				.Returns("Prohibited Application Detected");

			messageBox
				.Setup(m => m.Show(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<MessageBoxAction>(), It.IsAny<MessageBoxIcon>(), It.IsAny<IWindow>()))
				.Callback<string, string, MessageBoxAction, MessageBoxIcon, IWindow>((msg, title, action, icon, parent) =>
				{
					displayedMessage = msg;
					displayedTitle = title;
				})
				.Returns(MessageBoxResult.Ok);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(initialization);

			var result = sut.Perform();

			monitor.Verify(m => m.Initialize(It.Is<ApplicationSettings>(s => s == context.Settings.Applications)), Times.Once);
			monitor.Verify(m => m.TryTerminate(It.IsAny<RunningApplication>()), Times.Never);
			monitor.Verify(m => m.Start(), Times.Never);
			monitor.VerifyNoOtherCalls();
			factory.VerifyNoOtherCalls();
			messageBox.Verify(
				m => m.Show(
					It.IsAny<string>(),
					It.Is<string>(t => t == "Prohibited Application Detected"),
					It.Is<MessageBoxAction>(a => a == MessageBoxAction.Ok),
					It.Is<MessageBoxIcon>(i => i == MessageBoxIcon.Error),
					It.Is<IWindow>(w => w == splashScreen.Object)),
				Times.Once);

			Assert.AreEqual(OperationResult.Aborted, result);
			Assert.AreEqual("Prohibited Application Detected", displayedTitle);
			Assert.IsNotNull(displayedMessage);
			StringAssert.Contains(displayedMessage, "- AnyDesk.exe");
			StringAssert.Contains(displayedMessage, "- Cluely.exe");
			StringAssert.Contains(displayedMessage, "- obs64.exe");
		}

		[TestMethod]
		public void Perform_MustDeduplicateAndSortProhibitedApplicationsInBlockMessage()
		{
			var initialization = new InitializationResult();
			var displayedMessage = default(string);

			initialization.RunningApplications.Add(new RunningApplication("obs64.exe"));
			initialization.RunningApplications.Add(new RunningApplication("OBS64.EXE"));
			initialization.RunningApplications.Add(new RunningApplication("AnyDesk.exe"));

			text.Setup(t => t.Get(TextKey.MessageBox_ProhibitedApplicationsDetected)).Returns("Blocked:");
			messageBox
				.Setup(m => m.Show(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<MessageBoxAction>(), It.IsAny<MessageBoxIcon>(), It.IsAny<IWindow>()))
				.Callback<string, string, MessageBoxAction, MessageBoxIcon, IWindow>((msg, title, action, icon, parent) => displayedMessage = msg)
				.Returns(MessageBoxResult.Ok);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(initialization);

			var result = sut.Perform();

			Assert.AreEqual(OperationResult.Aborted, result);
			Assert.IsNotNull(displayedMessage);
			Assert.IsTrue(displayedMessage.IndexOf("- AnyDesk.exe", StringComparison.Ordinal) < displayedMessage.IndexOf("- obs64.exe", StringComparison.Ordinal));
			Assert.AreEqual(
				displayedMessage.IndexOf("obs64.exe", StringComparison.OrdinalIgnoreCase),
				displayedMessage.LastIndexOf("obs64.exe", StringComparison.OrdinalIgnoreCase));
		}

		[TestMethod]
		public void Perform_MustAbortIfUserCancelsApplicationLocationSelection()
		{
			var application = new Mock<IApplication<IApplicationWindow>>().Object;
			var applicationSettings = new WhitelistApplication { AllowCustomPath = true };

			context.Settings.Applications.Whitelist.Add(applicationSettings);
			factory.Setup(f => f.TryCreate(It.IsAny<WhitelistApplication>(), out application)).Returns(FactoryResult.NotFound);
			fileSystemDialog
				.Setup(d => d.Show(
					It.IsAny<FileSystemElement>(),
					It.IsAny<FileSystemOperation>(),
					It.IsAny<string>(),
					It.IsAny<string>(),
					It.IsAny<string>(),
					It.IsAny<IWindow>(),
					It.IsAny<bool>(),
					It.IsAny<bool>()))
				.Returns(new FileSystemDialogResult { Success = false });
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			var result = sut.Perform();

			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == applicationSettings), out application), Times.Once);

			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustAllowUserToChooseApplicationLocation()
		{
			var application = new Mock<IApplication<IApplicationWindow>>().Object;
			var applicationSettings = new WhitelistApplication { AllowCustomPath = true };
			var attempt = 0;
			var correct = new Random().Next(2, 50);
			var factoryResult = new Func<FactoryResult>(() => ++attempt == correct ? FactoryResult.Success : FactoryResult.NotFound);

			context.Settings.Applications.Whitelist.Add(applicationSettings);
			factory.Setup(f => f.TryCreate(It.IsAny<WhitelistApplication>(), out application)).Returns(factoryResult);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());
			fileSystemDialog
				.Setup(d => d.Show(
					It.IsAny<FileSystemElement>(),
					It.IsAny<FileSystemOperation>(),
					It.IsAny<string>(),
					It.IsAny<string>(),
					It.IsAny<string>(),
					It.IsAny<IWindow>(),
					It.IsAny<bool>(),
					It.IsAny<bool>()))
				.Returns(new FileSystemDialogResult { Success = true });

			var result = sut.Perform();

			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == applicationSettings), out application), Times.Exactly(correct));

			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustDenyApplicationLocationSelection()
		{
			var application = new Mock<IApplication<IApplicationWindow>>().Object;
			var applicationSettings = new WhitelistApplication { AllowCustomPath = false };

			context.Settings.Applications.Whitelist.Add(applicationSettings);
			factory.Setup(f => f.TryCreate(It.IsAny<WhitelistApplication>(), out application)).Returns(FactoryResult.NotFound);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			var result = sut.Perform();

			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == applicationSettings), out application), Times.Once);
			fileSystemDialog.VerifyNoOtherCalls();

			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustFailIfAutoTerminationFails()
		{
			var initialization = new InitializationResult();

			initialization.FailedAutoTerminations.Add(new RunningApplication(default));
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(initialization);

			var result = sut.Perform();

			monitor.Verify(m => m.Initialize(It.Is<ApplicationSettings>(s => s == context.Settings.Applications)), Times.Once);
			monitor.VerifyNoOtherCalls();

			Assert.AreEqual(OperationResult.Failed, result);
		}

		[TestMethod]
		public void Perform_MustSucceedAndStartMonitorAfterProhibitedApplicationIsClosed()
		{
			var blockedInitialization = new InitializationResult();
			var cleanInitialization = new InitializationResult();

			context.Settings.Security.KioskMode = KioskMode.CreateNewDesktop;
			blockedInitialization.RunningApplications.Add(new RunningApplication("AnyDesk.exe"));

			monitor.SetupSequence(m => m.Initialize(It.IsAny<ApplicationSettings>()))
				.Returns(blockedInitialization)
				.Returns(cleanInitialization);
			messageBox
				.Setup(m => m.Show(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<MessageBoxAction>(), It.IsAny<MessageBoxIcon>(), It.IsAny<IWindow>()))
				.Returns(MessageBoxResult.Ok);

			var firstAttempt = sut.Perform();
			var secondAttempt = sut.Perform();

			Assert.AreEqual(OperationResult.Aborted, firstAttempt);
			Assert.AreEqual(OperationResult.Success, secondAttempt);
			monitor.Verify(m => m.Initialize(It.Is<ApplicationSettings>(s => s == context.Settings.Applications)), Times.Exactly(2));
			monitor.Verify(m => m.TryTerminate(It.IsAny<RunningApplication>()), Times.Never);
			monitor.Verify(m => m.Start(), Times.Once);
		}

		[TestMethod]
		public void Perform_MustIndicateApplicationInitializationFailure()
		{
			var application = new Mock<IApplication<IApplicationWindow>>().Object;
			var applicationSettings = new WhitelistApplication();

			context.Settings.Applications.Whitelist.Add(applicationSettings);
			factory.Setup(f => f.TryCreate(It.IsAny<WhitelistApplication>(), out application)).Returns(FactoryResult.Error);
			messageBox
				.Setup(m => m.Show(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<MessageBoxAction>(), It.IsAny<MessageBoxIcon>(), It.IsAny<IWindow>()))
				.Returns(MessageBoxResult.No);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			var result = sut.Perform();

			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == applicationSettings), out application), Times.Once);
			messageBox.Verify(m => m.Show(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<MessageBoxAction>(), It.Is<MessageBoxIcon>(i => i == MessageBoxIcon.Error), It.IsAny<IWindow>()), Times.Once);

			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustInitializeApplications()
		{
			var application1 = new Mock<IApplication<IApplicationWindow>>().Object;
			var application2 = new Mock<IApplication<IApplicationWindow>>().Object;
			var application3 = new Mock<IApplication<IApplicationWindow>>().Object;
			var application1Settings = new WhitelistApplication();
			var application2Settings = new WhitelistApplication();
			var application3Settings = new WhitelistApplication();

			context.Settings.Applications.Whitelist.Add(application1Settings);
			context.Settings.Applications.Whitelist.Add(application2Settings);
			context.Settings.Applications.Whitelist.Add(application3Settings);
			factory.Setup(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == application1Settings), out application1)).Returns(FactoryResult.Success);
			factory.Setup(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == application2Settings), out application2)).Returns(FactoryResult.Success);
			factory.Setup(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == application3Settings), out application3)).Returns(FactoryResult.Success);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			var result = sut.Perform();

			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == application1Settings), out application1), Times.Once);
			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == application1Settings), out application2), Times.Once);
			factory.Verify(f => f.TryCreate(It.Is<WhitelistApplication>(a => a == application1Settings), out application3), Times.Once);
			monitor.Verify(m => m.Initialize(It.Is<ApplicationSettings>(s => s == context.Settings.Applications)), Times.Once);
			monitor.Verify(m => m.TryTerminate(It.IsAny<RunningApplication>()), Times.Never);

			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustNotStartMonitorWithoutKioskMode()
		{
			context.Settings.Security.KioskMode = KioskMode.None;
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			var result = sut.Perform();

			monitor.Verify(m => m.Start(), Times.Never);
			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustStartMonitorWithKioskMode()
		{
			context.Settings.Security.KioskMode = KioskMode.CreateNewDesktop;
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			var result = sut.Perform();

			monitor.Verify(m => m.Start(), Times.Once);
			Assert.AreEqual(OperationResult.Success, result);

			context.Settings.Security.KioskMode = KioskMode.DisableExplorerShell;
			monitor.Reset();
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(new InitializationResult());

			result = sut.Perform();

			monitor.Verify(m => m.Start(), Times.Once);
			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Perform_MustNotOfferAutoTerminationForMultipleProhibitedApplications()
		{
			var initialization = new InitializationResult();

			initialization.RunningApplications.Add(new RunningApplication("TeamViewer.exe"));
			initialization.RunningApplications.Add(new RunningApplication("NVIDIA Broadcast.exe"));
			initialization.RunningApplications.Add(new RunningApplication("InterviewCoder.exe"));

			messageBox
				.Setup(m => m.Show(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<MessageBoxAction>(), It.IsAny<MessageBoxIcon>(), It.IsAny<IWindow>()))
				.Returns(MessageBoxResult.Ok);
			monitor.Setup(m => m.Initialize(It.IsAny<ApplicationSettings>())).Returns(initialization);

			var result = sut.Perform();

			monitor.Verify(m => m.Initialize(It.Is<ApplicationSettings>(s => s == context.Settings.Applications)), Times.Once);
			monitor.Verify(m => m.TryTerminate(It.IsAny<RunningApplication>()), Times.Never);
			monitor.Verify(m => m.Start(), Times.Never);
			messageBox.Verify(
				m => m.Show(
					It.IsAny<string>(),
					It.IsAny<string>(),
					It.Is<MessageBoxAction>(a => a == MessageBoxAction.YesNo),
					It.IsAny<MessageBoxIcon>(),
					It.IsAny<IWindow>()),
				Times.Never);

			Assert.AreEqual(OperationResult.Aborted, result);
		}

		[TestMethod]
		public void Revert_MustNotStopMonitorWithoutKioskMode()
		{
			context.Settings.Security.KioskMode = KioskMode.None;

			var result = sut.Revert();

			monitor.Verify(m => m.Stop(), Times.Never);
			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Revert_MustStopMonitorWithKioskMode()
		{
			context.Settings.Security.KioskMode = KioskMode.CreateNewDesktop;

			var result = sut.Revert();

			monitor.Verify(m => m.Stop(), Times.Once);
			Assert.AreEqual(OperationResult.Success, result);

			context.Settings.Security.KioskMode = KioskMode.DisableExplorerShell;
			monitor.Reset();

			result = sut.Revert();

			monitor.Verify(m => m.Stop(), Times.Once);
			Assert.AreEqual(OperationResult.Success, result);
		}

		[TestMethod]
		public void Revert_MustTerminateApplications()
		{
			var application1 = new Mock<IApplication<IApplicationWindow>>();
			var application2 = new Mock<IApplication<IApplicationWindow>>();
			var application3 = new Mock<IApplication<IApplicationWindow>>();

			context.Applications.Add(application1.Object);
			context.Applications.Add(application2.Object);
			context.Applications.Add(application3.Object);

			var result = sut.Revert();

			application1.Verify(a => a.Terminate(), Times.Once);
			application2.Verify(a => a.Terminate(), Times.Once);
			application3.Verify(a => a.Terminate(), Times.Once);

			Assert.AreEqual(OperationResult.Success, result);
		}
	}
}
