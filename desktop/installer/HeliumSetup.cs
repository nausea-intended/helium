using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Forms;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;

namespace HeliumSetup
{
    public class SetupWindow : Window
    {
        private const double CardWidth = 760.0;
        private const double CardHeight = 420.0;
        private const double ArtWidth = 300.0;
        private const double CornerRad = 14.0;

        private string _version;
        private string _installDir;
        private bool _isInstalling;

        private Grid _setupPanel;
        private Grid _progressPanel;
        private Grid _donePanel;

        private System.Windows.Controls.TextBox _pathBox;
        private System.Windows.Controls.CheckBox _launchCheck;
        private TextBlock _errorText;

        private Border _progressFill;
        private TextBlock _installSubText;
        private TextBlock _statusText;
        private TextBlock _percentText;
        private TextBlock _donePathText;
        private System.Windows.Controls.Button _closeBtn;

        public SetupWindow()
        {
            _version = GetAppVersion();
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            _installDir = Path.Combine(localAppData, "Programs", "Helium");

            Title = "Helium Setup";
            Width = CardWidth + 72.0;
            Height = CardHeight + 72.0;
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            ResizeMode = ResizeMode.NoResize;
            UseLayoutRounding = true;
            SnapsToDevicePixels = true;

            BitmapImage windowIcon = LoadEmbeddedImage("appicon.png");
            if (windowIcon != null)
            {
                Icon = windowIcon;
            }

            BuildUi();

            MouseLeftButtonDown += OnWindowDrag;
        }

        private string GetAppVersion()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                AssemblyInformationalVersionAttribute info =
                    (AssemblyInformationalVersionAttribute)Attribute.GetCustomAttribute(
                        asm, typeof(AssemblyInformationalVersionAttribute));
                if (info != null && !string.IsNullOrEmpty(info.InformationalVersion))
                {
                    return info.InformationalVersion;
                }
                Version v = asm.GetName().Version;
                if (v != null)
                {
                    return string.Format("{0}.{1}.{2}", v.Major, v.Minor, v.Build);
                }
            }
            catch { }
            return "1.0.0";
        }

        private void OnWindowDrag(object sender, MouseButtonEventArgs e)
        {
            if (e.ButtonState == MouseButtonState.Pressed)
            {
                try { DragMove(); } catch { }
            }
        }

        private SolidColorBrush Rgb(byte r, byte g, byte b)
        {
            return new SolidColorBrush(Color.FromRgb(r, g, b));
        }

        private SolidColorBrush Argb(byte a, byte r, byte g, byte b)
        {
            return new SolidColorBrush(Color.FromArgb(a, r, g, b));
        }

        private BitmapImage LoadEmbeddedImage(string resourceName)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            Stream stream = asm.GetManifestResourceStream(resourceName);
            if (stream == null) return null;
            try
            {
                BitmapImage img = new BitmapImage();
                img.BeginInit();
                img.CacheOption = BitmapCacheOption.OnLoad;
                img.StreamSource = stream;
                img.EndInit();
                img.Freeze();
                return img;
            }
            finally
            {
                stream.Dispose();
            }
        }

        private void BuildUi()
        {
            Grid outer = new Grid();
            outer.Margin = new Thickness(36);
            outer.Width = CardWidth;
            outer.Height = CardHeight;

            // Deep ambient drop shadow directly over desktop wallpaper
            Border shadowBorder = new Border();
            shadowBorder.CornerRadius = new CornerRadius(CornerRad);
            shadowBorder.Background = Rgb(13, 16, 23);
            DropShadowEffect shadow = new DropShadowEffect();
            shadow.Color = Colors.Black;
            shadow.BlurRadius = 46;
            shadow.ShadowDepth = 14;
            shadow.Opacity = 0.74;
            shadowBorder.Effect = shadow;
            outer.Children.Add(shadowBorder);

            // Clipped split-canvas card content
            Grid card = new Grid();
            card.Width = CardWidth;
            card.Height = CardHeight;
            card.Clip = new RectangleGeometry(new Rect(0, 0, CardWidth, CardHeight), CornerRad, CornerRad);

            ColumnDefinition colLeft = new ColumnDefinition();
            colLeft.Width = new GridLength(ArtWidth);
            ColumnDefinition colRight = new ColumnDefinition();
            colRight.Width = new GridLength(1, GridUnitType.Star);
            card.ColumnDefinitions.Add(colLeft);
            card.ColumnDefinitions.Add(colRight);

            // Left: Crisp full-bleed key art with seamless right-edge obsidian blend
            Grid artHost = new Grid();
            artHost.Background = Rgb(7, 13, 24);
            Grid.SetColumn(artHost, 0);

            BitmapImage keyArt = LoadEmbeddedImage("keyart.png");
            if (keyArt != null)
            {
                System.Windows.Controls.Image artImg = new System.Windows.Controls.Image();
                artImg.Source = keyArt;
                artImg.Stretch = Stretch.UniformToFill;
                artImg.HorizontalAlignment = System.Windows.HorizontalAlignment.Center;
                artImg.VerticalAlignment = VerticalAlignment.Center;
                RenderOptions.SetBitmapScalingMode(artImg, BitmapScalingMode.HighQuality);
                artHost.Children.Add(artImg);
            }

            Border artFade = new Border();
            artFade.IsHitTestVisible = false;
            LinearGradientBrush fadeBrush = new LinearGradientBrush();
            fadeBrush.StartPoint = new Point(0, 0.5);
            fadeBrush.EndPoint = new Point(1, 0.5);
            fadeBrush.GradientStops.Add(new GradientStop(Color.FromArgb(0, 13, 16, 23), 0.72));
            fadeBrush.GradientStops.Add(new GradientStop(Color.FromArgb(235, 13, 16, 23), 0.97));
            fadeBrush.GradientStops.Add(new GradientStop(Color.FromRgb(13, 16, 23), 1.0));
            artFade.Background = fadeBrush;
            artHost.Children.Add(artFade);

            card.Children.Add(artHost);

            // Right: Clean dark obsidian panel with subtle radial highlight
            Grid rightHost = new Grid();
            RadialGradientBrush panelBg = new RadialGradientBrush();
            panelBg.Center = new Point(1.0, 0.0);
            panelBg.GradientOrigin = new Point(1.0, 0.0);
            panelBg.RadiusX = 0.85;
            panelBg.RadiusY = 0.75;
            panelBg.GradientStops.Add(new GradientStop(Color.FromRgb(19, 29, 48), 0.0));
            panelBg.GradientStops.Add(new GradientStop(Color.FromRgb(13, 16, 23), 1.0));
            rightHost.Background = panelBg;
            Grid.SetColumn(rightHost, 1);

            // Close button (top-right)
            _closeBtn = new System.Windows.Controls.Button();
            _closeBtn.Content = "\u2715";
            _closeBtn.Width = 28;
            _closeBtn.Height = 28;
            _closeBtn.HorizontalAlignment = System.Windows.HorizontalAlignment.Right;
            _closeBtn.VerticalAlignment = VerticalAlignment.Top;
            _closeBtn.Margin = new Thickness(0, 14, 14, 0);
            _closeBtn.Foreground = Rgb(124, 136, 156);
            _closeBtn.Background = Brushes.Transparent;
            _closeBtn.BorderThickness = new Thickness(0);
            _closeBtn.FontSize = 11.5;
            _closeBtn.Cursor = System.Windows.Input.Cursors.Hand;
            _closeBtn.Style = BuildFlatButtonStyle(Colors.Transparent, Color.FromRgb(28, 34, 46), 6.0);
            _closeBtn.Click += OnCloseClicked;
            rightHost.Children.Add(_closeBtn);

            Grid layout = new Grid();
            layout.Margin = new Thickness(32, 34, 38, 30);
            RowDefinition r0 = new RowDefinition();
            r0.Height = GridLength.Auto;
            RowDefinition r1 = new RowDefinition();
            r1.Height = new GridLength(1, GridUnitType.Star);
            layout.RowDefinitions.Add(r0);
            layout.RowDefinitions.Add(r1);

            // Clean unboxed top brand & version row
            Grid topBar = new Grid();
            topBar.Margin = new Thickness(0, 0, 28, 0);
            ColumnDefinition t0 = new ColumnDefinition();
            t0.Width = new GridLength(1, GridUnitType.Star);
            ColumnDefinition t1 = new ColumnDefinition();
            t1.Width = GridLength.Auto;
            topBar.ColumnDefinitions.Add(t0);
            topBar.ColumnDefinitions.Add(t1);

            StackPanel brandRow = new StackPanel();
            brandRow.Orientation = System.Windows.Controls.Orientation.Horizontal;
            brandRow.VerticalAlignment = VerticalAlignment.Center;

            BitmapImage logoImg = LoadEmbeddedImage("logo.png");
            if (logoImg != null)
            {
                System.Windows.Controls.Image logo = new System.Windows.Controls.Image();
                logo.Source = logoImg;
                logo.Width = 22;
                logo.Height = 22;
                logo.Margin = new Thickness(0, 0, 9, 0);
                RenderOptions.SetBitmapScalingMode(logo, BitmapScalingMode.HighQuality);
                brandRow.Children.Add(logo);
            }

            TextBlock brandName = new TextBlock();
            brandName.Text = "Helium Setup";
            brandName.FontFamily = new FontFamily("Segoe UI");
            brandName.FontSize = 12.5;
            brandName.FontWeight = FontWeights.Medium;
            brandName.Foreground = Rgb(140, 152, 172);
            brandName.VerticalAlignment = VerticalAlignment.Center;
            brandRow.Children.Add(brandName);
            Grid.SetColumn(brandRow, 0);
            topBar.Children.Add(brandRow);

            TextBlock verLabel = new TextBlock();
            verLabel.Text = string.Format("v{0}", _version);
            verLabel.FontFamily = new FontFamily("Consolas, Segoe UI");
            verLabel.FontSize = 11;
            verLabel.Foreground = Rgb(92, 103, 122);
            verLabel.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(verLabel, 1);
            topBar.Children.Add(verLabel);

            Grid.SetRow(topBar, 0);
            layout.Children.Add(topBar);

            // Stage
            Grid stage = new Grid();
            stage.Margin = new Thickness(0, 26, 0, 0);
            _setupPanel = BuildSetupPanel();
            _progressPanel = BuildProgressPanel();
            _donePanel = BuildDonePanel();

            _progressPanel.Visibility = Visibility.Collapsed;
            _donePanel.Visibility = Visibility.Collapsed;

            stage.Children.Add(_setupPanel);
            stage.Children.Add(_progressPanel);
            stage.Children.Add(_donePanel);

            Grid.SetRow(stage, 1);
            layout.Children.Add(stage);

            rightHost.Children.Add(layout);
            card.Children.Add(rightHost);
            outer.Children.Add(card);

            // Crisp outer hairline border
            Border rim = new Border();
            rim.CornerRadius = new CornerRadius(CornerRad);
            rim.BorderThickness = new Thickness(1);
            rim.BorderBrush = Argb(22, 255, 255, 255);
            rim.IsHitTestVisible = false;
            outer.Children.Add(rim);

            Content = outer;
        }

        private Style BuildFlatButtonStyle(Color normalBg, Color hoverBg, double radius)
        {
            Style style = new Style(typeof(System.Windows.Controls.Button));
            ControlTemplate template = new ControlTemplate(typeof(System.Windows.Controls.Button));
            FrameworkElementFactory border = new FrameworkElementFactory(typeof(Border));
            border.Name = "bd";
            border.SetValue(Border.BackgroundProperty, new SolidColorBrush(normalBg));
            border.SetValue(Border.CornerRadiusProperty, new CornerRadius(radius));
            border.SetValue(Border.BorderThicknessProperty, new Thickness(0));

            FrameworkElementFactory presenter = new FrameworkElementFactory(typeof(ContentPresenter));
            presenter.SetValue(ContentPresenter.HorizontalAlignmentProperty, System.Windows.HorizontalAlignment.Center);
            presenter.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            border.AppendChild(presenter);
            template.VisualTree = border;

            Trigger hover = new Trigger();
            hover.Property = UIElement.IsMouseOverProperty;
            hover.Value = true;
            hover.Setters.Add(new Setter(Border.BackgroundProperty, new SolidColorBrush(hoverBg), "bd"));
            template.Triggers.Add(hover);

            style.Setters.Add(new Setter(System.Windows.Controls.Control.TemplateProperty, template));
            return style;
        }

        private Grid BuildSetupPanel()
        {
            Grid panel = new Grid();
            StackPanel stack = new StackPanel();

            TextBlock title = new TextBlock();
            title.Text = "Install Helium";
            title.FontFamily = new FontFamily("Segoe UI Semibold, Segoe UI");
            title.FontSize = 30;
            title.Foreground = Brushes.White;
            stack.Children.Add(title);

            TextBlock desc = new TextBlock();
            desc.Text = "Collaborative Code Studio  \u00B7  Windows x64";
            desc.FontFamily = new FontFamily("Segoe UI");
            desc.FontSize = 13;
            desc.Foreground = Rgb(142, 155, 176);
            desc.Margin = new Thickness(0, 6, 0, 26);
            stack.Children.Add(desc);

            TextBlock locLabel = new TextBlock();
            locLabel.Text = "Destination folder";
            locLabel.FontFamily = new FontFamily("Segoe UI");
            locLabel.FontSize = 11.5;
            locLabel.Foreground = Rgb(134, 146, 166);
            locLabel.Margin = new Thickness(0, 0, 0, 7);
            stack.Children.Add(locLabel);

            Border pathCard = new Border();
            pathCard.Background = Rgb(20, 24, 34);
            pathCard.BorderBrush = Rgb(38, 45, 61);
            pathCard.BorderThickness = new Thickness(1);
            pathCard.CornerRadius = new CornerRadius(8);
            pathCard.Padding = new Thickness(11, 5, 6, 5);

            Grid pathGrid = new Grid();
            ColumnDefinition pc0 = new ColumnDefinition();
            pc0.Width = new GridLength(1, GridUnitType.Star);
            ColumnDefinition pc1 = new ColumnDefinition();
            pc1.Width = GridLength.Auto;
            pathGrid.ColumnDefinitions.Add(pc0);
            pathGrid.ColumnDefinitions.Add(pc1);

            _pathBox = new System.Windows.Controls.TextBox();
            _pathBox.Text = _installDir;
            _pathBox.Background = Brushes.Transparent;
            _pathBox.BorderThickness = new Thickness(0);
            _pathBox.Foreground = Rgb(226, 232, 240);
            _pathBox.CaretBrush = Rgb(61, 169, 255);
            _pathBox.FontFamily = new FontFamily("Consolas, Segoe UI");
            _pathBox.FontSize = 11.5;
            _pathBox.VerticalContentAlignment = VerticalAlignment.Center;
            _pathBox.Margin = new Thickness(0, 0, 8, 0);
            Grid.SetColumn(_pathBox, 0);
            pathGrid.Children.Add(_pathBox);

            System.Windows.Controls.Button browseBtn = new System.Windows.Controls.Button();
            browseBtn.Content = "Browse";
            browseBtn.Width = 68;
            browseBtn.Height = 28;
            browseBtn.Foreground = Rgb(218, 224, 234);
            browseBtn.FontFamily = new FontFamily("Segoe UI");
            browseBtn.FontSize = 11.5;
            browseBtn.Cursor = System.Windows.Input.Cursors.Hand;
            browseBtn.Style = BuildFlatButtonStyle(Color.FromRgb(32, 39, 53), Color.FromRgb(45, 54, 72), 6.0);
            browseBtn.Click += OnBrowseClicked;
            Grid.SetColumn(browseBtn, 1);
            pathGrid.Children.Add(browseBtn);

            pathCard.Child = pathGrid;
            stack.Children.Add(pathCard);

            _launchCheck = new System.Windows.Controls.CheckBox();
            _launchCheck.Content = "Launch Helium after installation";
            _launchCheck.IsChecked = true;
            _launchCheck.Foreground = Rgb(164, 174, 192);
            _launchCheck.FontFamily = new FontFamily("Segoe UI");
            _launchCheck.FontSize = 12;
            _launchCheck.Margin = new Thickness(1, 14, 0, 0);
            stack.Children.Add(_launchCheck);

            _errorText = new TextBlock();
            _errorText.Foreground = Rgb(244, 135, 113);
            _errorText.FontSize = 11.5;
            _errorText.TextWrapping = TextWrapping.Wrap;
            _errorText.Margin = new Thickness(0, 10, 0, 0);
            _errorText.Visibility = Visibility.Collapsed;
            stack.Children.Add(_errorText);

            panel.Children.Add(stack);

            System.Windows.Controls.Button installBtn = new System.Windows.Controls.Button();
            installBtn.Content = "Install";
            installBtn.Height = 40;
            installBtn.HorizontalAlignment = System.Windows.HorizontalAlignment.Stretch;
            installBtn.VerticalAlignment = VerticalAlignment.Bottom;
            installBtn.Foreground = Brushes.White;
            installBtn.FontFamily = new FontFamily("Segoe UI Semibold, Segoe UI");
            installBtn.FontSize = 13.5;
            installBtn.Cursor = System.Windows.Input.Cursors.Hand;
            installBtn.Style = BuildFlatButtonStyle(Color.FromRgb(29, 127, 240), Color.FromRgb(54, 146, 250), 8.0);
            installBtn.Click += OnInstallClicked;
            panel.Children.Add(installBtn);

            return panel;
        }

        private Grid BuildProgressPanel()
        {
            Grid panel = new Grid();

            // Calm flagship hero spacing
            StackPanel stack = new StackPanel();
            stack.Margin = new Thickness(0, 26, 0, 0);

            TextBlock title = new TextBlock();
            title.Text = "Installing Helium";
            title.FontFamily = new FontFamily("Segoe UI Semibold, Segoe UI");
            title.FontSize = 30;
            title.Foreground = Brushes.White;
            stack.Children.Add(title);

            _installSubText = new TextBlock();
            _installSubText.Text = _installDir;
            _installSubText.FontFamily = new FontFamily("Segoe UI");
            _installSubText.FontSize = 12.5;
            _installSubText.Foreground = Rgb(136, 150, 171);
            _installSubText.TextTrimming = TextTrimming.CharacterEllipsis;
            _installSubText.Margin = new Thickness(0, 8, 0, 0);
            stack.Children.Add(_installSubText);

            panel.Children.Add(stack);

            // Bottom Anodized 4px Track Cluster
            StackPanel bottom = new StackPanel();
            bottom.VerticalAlignment = VerticalAlignment.Bottom;

            Grid meta = new Grid();
            meta.Margin = new Thickness(0, 0, 0, 9);
            ColumnDefinition m0 = new ColumnDefinition();
            m0.Width = new GridLength(1, GridUnitType.Star);
            ColumnDefinition m1 = new ColumnDefinition();
            m1.Width = GridLength.Auto;
            meta.ColumnDefinitions.Add(m0);
            meta.ColumnDefinitions.Add(m1);

            _statusText = new TextBlock();
            _statusText.Text = "Preparing installer payload\u2026";
            _statusText.FontFamily = new FontFamily("Segoe UI");
            _statusText.FontSize = 12;
            _statusText.Foreground = Rgb(198, 208, 223);
            _statusText.TextTrimming = TextTrimming.CharacterEllipsis;
            Grid.SetColumn(_statusText, 0);
            meta.Children.Add(_statusText);

            _percentText = new TextBlock();
            _percentText.Text = "0%";
            _percentText.FontFamily = new FontFamily("Consolas, Segoe UI");
            _percentText.FontSize = 11.5;
            _percentText.Foreground = Rgb(226, 232, 240);
            _percentText.Margin = new Thickness(12, 0, 0, 0);
            Grid.SetColumn(_percentText, 1);
            meta.Children.Add(_percentText);

            bottom.Children.Add(meta);

            double trackWidth = CardWidth - ArtWidth - 70.0;
            Border track = new Border();
            track.Height = 4;
            track.CornerRadius = new CornerRadius(2);
            track.Background = Rgb(24, 31, 45);
            track.ClipToBounds = true;

            _progressFill = new Border();
            _progressFill.Height = 4;
            _progressFill.Width = 0;
            _progressFill.HorizontalAlignment = System.Windows.HorizontalAlignment.Left;
            _progressFill.CornerRadius = new CornerRadius(2);
            _progressFill.ClipToBounds = true;

            LinearGradientBrush barGrad = new LinearGradientBrush();
            barGrad.StartPoint = new Point(0, 0.5);
            barGrad.EndPoint = new Point(1, 0.5);
            barGrad.GradientStops.Add(new GradientStop(Color.FromRgb(26, 108, 232), 0.0));
            barGrad.GradientStops.Add(new GradientStop(Color.FromRgb(61, 169, 255), 0.78));
            barGrad.GradientStops.Add(new GradientStop(Color.FromRgb(184, 226, 255), 1.0));
            _progressFill.Background = barGrad;

            Grid fillOverlay = new Grid();

            // Subtle satin sheen gliding inside the active bar
            Border sheen = new Border();
            sheen.Width = 110;
            sheen.Height = 4;
            sheen.HorizontalAlignment = System.Windows.HorizontalAlignment.Left;
            LinearGradientBrush sheenBrush = new LinearGradientBrush();
            sheenBrush.StartPoint = new Point(0, 0.5);
            sheenBrush.EndPoint = new Point(1, 0.5);
            sheenBrush.GradientStops.Add(new GradientStop(Color.FromArgb(0, 255, 255, 255), 0.0));
            sheenBrush.GradientStops.Add(new GradientStop(Color.FromArgb(85, 255, 255, 255), 0.5));
            sheenBrush.GradientStops.Add(new GradientStop(Color.FromArgb(0, 255, 255, 255), 1.0));
            sheen.Background = sheenBrush;

            TranslateTransform sheenX = new TranslateTransform(-120, 0);
            sheen.RenderTransform = sheenX;
            DoubleAnimation sheenAnim = new DoubleAnimation(-120, trackWidth + 40, TimeSpan.FromMilliseconds(1700));
            sheenAnim.RepeatBehavior = RepeatBehavior.Forever;
            sheenX.BeginAnimation(TranslateTransform.XProperty, sheenAnim);
            fillOverlay.Children.Add(sheen);

            // Razor-sharp 2px specular leading edge
            Border tip = new Border();
            tip.Width = 2;
            tip.Height = 4;
            tip.HorizontalAlignment = System.Windows.HorizontalAlignment.Right;
            tip.Background = Rgb(234, 246, 255);
            fillOverlay.Children.Add(tip);

            _progressFill.Child = fillOverlay;
            track.Child = _progressFill;
            bottom.Children.Add(track);

            TextBlock note = new TextBlock();
            note.Text = "Please wait while Helium completes setup";
            note.FontFamily = new FontFamily("Segoe UI");
            note.FontSize = 10.5;
            note.Foreground = Rgb(79, 89, 108);
            note.Margin = new Thickness(0, 10, 0, 0);
            bottom.Children.Add(note);

            panel.Children.Add(bottom);

            return panel;
        }

        private Grid BuildDonePanel()
        {
            Grid panel = new Grid();
            StackPanel stack = new StackPanel();
            stack.Margin = new Thickness(0, 26, 0, 0);

            TextBlock title = new TextBlock();
            title.Text = "Ready to code";
            title.FontFamily = new FontFamily("Segoe UI Semibold, Segoe UI");
            title.FontSize = 30;
            title.Foreground = Brushes.White;
            stack.Children.Add(title);

            _donePathText = new TextBlock();
            _donePathText.Text = "Helium has been installed on your computer.";
            _donePathText.FontFamily = new FontFamily("Segoe UI");
            _donePathText.FontSize = 13;
            _donePathText.Foreground = Rgb(142, 155, 176);
            _donePathText.TextWrapping = TextWrapping.Wrap;
            _donePathText.LineHeight = 19;
            _donePathText.Margin = new Thickness(0, 8, 0, 0);
            stack.Children.Add(_donePathText);

            panel.Children.Add(stack);

            System.Windows.Controls.Button launchBtn = new System.Windows.Controls.Button();
            launchBtn.Content = "Launch Helium";
            launchBtn.Height = 40;
            launchBtn.HorizontalAlignment = System.Windows.HorizontalAlignment.Stretch;
            launchBtn.VerticalAlignment = VerticalAlignment.Bottom;
            launchBtn.Foreground = Brushes.White;
            launchBtn.FontFamily = new FontFamily("Segoe UI Semibold, Segoe UI");
            launchBtn.FontSize = 13.5;
            launchBtn.Cursor = System.Windows.Input.Cursors.Hand;
            launchBtn.Style = BuildFlatButtonStyle(Color.FromRgb(29, 127, 240), Color.FromRgb(54, 146, 250), 8.0);
            launchBtn.Click += OnLaunchClicked;
            panel.Children.Add(launchBtn);

            return panel;
        }

        private void OnCloseClicked(object sender, RoutedEventArgs e)
        {
            if (_isInstalling) return;
            Close();
        }

        private void OnBrowseClicked(object sender, RoutedEventArgs e)
        {
            using (FolderBrowserDialog dlg = new FolderBrowserDialog())
            {
                dlg.Description = "Choose a folder to install Helium";
                dlg.SelectedPath = _pathBox.Text;
                dlg.ShowNewFolderButton = true;
                if (dlg.ShowDialog() == System.Windows.Forms.DialogResult.OK && !string.IsNullOrEmpty(dlg.SelectedPath))
                {
                    string picked = dlg.SelectedPath;
                    if (!picked.EndsWith("Helium", StringComparison.OrdinalIgnoreCase))
                    {
                        picked = Path.Combine(picked, "Helium");
                    }
                    _pathBox.Text = picked;
                }
            }
        }

        private void SetProgress(double percent, string status)
        {
            Dispatcher.BeginInvoke(new Action(delegate()
            {
                double trackWidth = CardWidth - ArtWidth - 70.0;
                double clamped = Math.Max(0.0, Math.Min(100.0, percent));
                double target = (clamped / 100.0) * trackWidth;

                CubicEase ease = new CubicEase();
                ease.EasingMode = EasingMode.EaseOut;

                DoubleAnimation anim = new DoubleAnimation(target, TimeSpan.FromMilliseconds(260));
                anim.EasingFunction = ease;
                _progressFill.BeginAnimation(FrameworkElement.WidthProperty, anim);

                _percentText.Text = string.Format("{0}%", (int)Math.Round(clamped));
                _statusText.Text = status;
            }));
        }

        private void OnInstallClicked(object sender, RoutedEventArgs e)
        {
            string targetDir = (_pathBox.Text ?? "").Trim().Trim('"');
            if (string.IsNullOrEmpty(targetDir))
            {
                _errorText.Text = "Please choose a valid installation folder.";
                _errorText.Visibility = Visibility.Visible;
                return;
            }

            _installDir = targetDir;
            _installSubText.Text = targetDir;
            bool autoLaunch = _launchCheck.IsChecked == true;
            _errorText.Visibility = Visibility.Collapsed;
            _isInstalling = true;
            _closeBtn.IsEnabled = false;
            _closeBtn.Opacity = 0.35;
            _setupPanel.Visibility = Visibility.Collapsed;
            _progressPanel.Visibility = Visibility.Visible;

            Thread worker = new Thread(delegate()
            {
                RunInstaller(targetDir, autoLaunch);
            });
            worker.IsBackground = true;
            worker.Start();
        }

        private void RunInstaller(string targetDir, bool autoLaunch)
        {
            string tempDir = Path.Combine(Path.GetTempPath(), "helium-setup-" + Guid.NewGuid().ToString("N"));
            string payloadPath = Path.Combine(tempDir, "HeliumPayload.exe");
            try
            {
                SetProgress(8, "Preparing installer payload\u2026");
                Directory.CreateDirectory(tempDir);

                Assembly asm = Assembly.GetExecutingAssembly();
                Stream res = asm.GetManifestResourceStream("HeliumPayload.exe");
                if (res == null)
                {
                    throw new InvalidOperationException("Embedded Helium installer payload was not found.");
                }

                long total = res.Length;
                long written = 0;
                byte[] buffer = new byte[1024 * 128];
                using (res)
                using (FileStream fs = new FileStream(payloadPath, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    int read;
                    int lastReported = 8;
                    while ((read = res.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        fs.Write(buffer, 0, read);
                        written += read;
                        if (total > 0)
                        {
                            int pct = 8 + (int)((written * 34) / total);
                            if (pct > lastReported)
                            {
                                lastReported = pct;
                                SetProgress(pct, "Extracting Helium runtime\u2026");
                            }
                        }
                    }
                }

                SetProgress(46, "Installing application files\u2026");
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = payloadPath;
                psi.Arguments = "/S /D=" + targetDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;

                using (Process proc = Process.Start(psi))
                {
                    if (proc == null)
                    {
                        throw new InvalidOperationException("Could not start the Helium installer process.");
                    }

                    double fakePct = 48.0;
                    while (!proc.WaitForExit(350))
                    {
                        if (fakePct < 92.0)
                        {
                            fakePct += (94.0 - fakePct) * 0.08;
                        }
                        string msg = "Extracting application files\u2026";
                        if (fakePct >= 72.0) msg = "Creating shortcuts and links\u2026";
                        if (fakePct >= 86.0) msg = "Finalizing installation\u2026";
                        SetProgress(fakePct, msg);
                    }

                    if (proc.ExitCode != 0)
                    {
                        throw new InvalidOperationException(
                            string.Format("Installer exited with code {0}.", proc.ExitCode));
                    }
                }

                SetProgress(100, "Complete");
                Thread.Sleep(320);

                Dispatcher.BeginInvoke(new Action(delegate()
                {
                    _isInstalling = false;
                    _closeBtn.IsEnabled = true;
                    _closeBtn.Opacity = 1.0;

                    if (autoLaunch)
                    {
                        string exePath = Path.Combine(targetDir, "Helium.exe");
                        if (File.Exists(exePath))
                        {
                            LaunchHelium(exePath);
                            Close();
                            return;
                        }
                    }

                    _progressPanel.Visibility = Visibility.Collapsed;
                    _donePathText.Text = string.Format("Installed to {0}.", targetDir);
                    _donePanel.Visibility = Visibility.Visible;
                }));
            }
            catch (Exception ex)
            {
                Dispatcher.BeginInvoke(new Action(delegate()
                {
                    _isInstalling = false;
                    _closeBtn.IsEnabled = true;
                    _closeBtn.Opacity = 1.0;
                    _progressPanel.Visibility = Visibility.Collapsed;
                    _setupPanel.Visibility = Visibility.Visible;
                    _errorText.Text = "Setup failed: " + ex.Message;
                    _errorText.Visibility = Visibility.Visible;
                }));
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempDir))
                    {
                        Directory.Delete(tempDir, true);
                    }
                }
                catch { }
            }
        }

        private void OnLaunchClicked(object sender, RoutedEventArgs e)
        {
            string exePath = Path.Combine(_installDir, "Helium.exe");
            if (File.Exists(exePath))
            {
                LaunchHelium(exePath);
            }
            Close();
        }

        private void LaunchHelium(string exePath)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exePath;
                psi.WorkingDirectory = Path.GetDirectoryName(exePath);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch { }
        }
    }

    public static class Program
    {
        [STAThread]
        public static void Main()
        {
            System.Windows.Application app = new System.Windows.Application();
            app.Run(new SetupWindow());
        }
    }
}
